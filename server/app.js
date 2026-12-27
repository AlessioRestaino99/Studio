import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { argon2id, argon2Verify } from 'hash-wasm';
import { and, asc, desc, eq, gt, isNull, lt, ne } from 'drizzle-orm';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createReadStream, existsSync, readdirSync } from 'node:fs';
import { basename, extname, resolve } from 'node:path';
import { DateTime } from 'luxon';
import { z } from 'zod';
import * as schema from './db.js';
import * as input from './validation.js';
import { autoBackup, makeBackup, restoreBackup } from './backup.js';
import { zone } from '../shared/domain.js';

const { users, sessions, loginAttempts, patients, notes, types, appointments, odontograms, versions, teeth, conditions, surfaces, toothChanges, audit, settings } = schema;
const now = () => new Date().toISOString();
const digest = value => createHash('sha256').update(value).digest('hex');
const fail = (statusCode, message) => { throw Object.assign(new Error(message), { statusCode }); };
const gone = status => ['cancelled', 'absent'].includes(status);

export async function createApp({
  directory = process.env.STUDIO_DATA || './data',
  databaseFile = process.env.STUDIO_DB_FILE,
  secure = process.env.STUDIO_HTTPS === '1',
  sessionMinutes = Number(process.env.STUDIO_SESSION_MINUTES || 30),
  backupKey = process.env.STUDIO_BACKUP_KEY,
  allowedHost = process.env.STUDIO_ALLOWED_HOST,
  staticFiles = true,
} = {}) {
  directory = resolve(directory);
  if (!Number.isFinite(sessionMinutes) || sessionMinutes < 1 || sessionMinutes > 1440) throw new Error('Timeout sessione non valido');
  const file = resolve(databaseFile || resolve(directory, 'studio.sqlite'));
  const encrypted = schema.needsKey(file);
  let store = encrypted ? null : schema.openDatabase(directory, file);
  let db = store?.db;
  let failures = [];
  const localUser = () => !encrypted && db.select().from(users).where(eq(users.password, 'local-open')).get();
  const accessMode = () => encrypted ? 'encrypted' : localUser() ? 'open' : 'legacy';
  const app = Fastify({ bodyLimit: 2 * 1024 * 1024, logger: { level: 'error' } });
  await app.register(cookie);
  const config = () => JSON.parse(db.select().from(settings).where(eq(settings.id, 'studio')).get().value);
  const log = (userId, action, subject = null, tx = db) => tx.insert(audit).values({ id: randomUUID(), userId, action, subject, created: now() }).run();
  const getPatient = patientId => db.select().from(patients).where(eq(patients.id, patientId)).get() ?? fail(404, 'Paziente non trovato');
  const getAppointment = appointmentId => db.select().from(appointments).where(and(eq(appointments.id, appointmentId), isNull(appointments.deleted))).get() ?? fail(404, 'Appuntamento non trovato');
  const param = (request, key = 'id') => input.id.parse(request.params[key]);
  const cookieOptions = { httpOnly: true, secure, sameSite: 'strict', path: '/' };
  const midnight = () => DateTime.now().setZone(zone).plus({ days: 1 }).startOf('day').toMillis();
  let unlockedUntil = 0;
  const pinHash = () => encrypted && db && Date.now() < unlockedUntil
    ? db.select().from(settings).where(eq(settings.id, 'quick-pin')).get()?.value : undefined;
  function unlockFile(password) {
    if (!existsSync(file)) fail(404, 'Database non disponibile');
    failures = failures.filter(time => Date.now() - time < 600000);
    if (failures.length >= 8) fail(429, 'Troppi tentativi. Riprova tra qualche minuto.');
    let unlocked;
    try {
      unlocked = schema.openDatabase(directory, file, password);
    } catch {
      failures.push(Date.now());
      fail(401, 'Password errata o database non compatibile');
    }
    if (store) unlocked.sqlite.close();
    else {
      store = unlocked;
      db = store.db;
      db.delete(sessions).run();
    }
    failures = [];
  }
  const newSession = (userId, reply) => {
    const token = randomBytes(32).toString('base64url');
    db.delete(sessions).where(lt(sessions.expires, Date.now())).run();
    const expires = encrypted ? unlockedUntil : Date.now() + sessionMinutes * 60000;
    db.insert(sessions).values({ id: digest(token), userId, expires }).run();
    reply.setCookie('studio_session', token, encrypted ? { ...cookieOptions, expires: new Date(expires) } : cookieOptions);
  };
  let loginRunning = false;
  let backupRunning = false;
  const backupPass = z.string().min(12).max(256);
  const hashSecret = password => argon2id({
    password, salt: randomBytes(16), parallelism: 1, iterations: 3,
    memorySize: 65536, hashLength: 32, outputType: 'encoded',
  });
  function checkLoginLimit() {
    db.delete(loginAttempts).where(lt(loginAttempts.created, Date.now() - 600000)).run();
    if (loginRunning || db.select({ id: loginAttempts.id }).from(loginAttempts).limit(8).all().length >= 8) {
      fail(429, 'Troppi tentativi. Riprova tra qualche minuto.');
    }
  }
  function badLogin() {
    db.insert(loginAttempts).values({ id: randomUUID(), created: Date.now() }).run();
    log(null, 'auth.failed');
    fail(401, 'PIN o password non validi');
  }
  app.decorateRequest('userId', null);
  app.addHook('onRequest', async (request, reply) => {
    const host = request.headers.host || '';
    if (!/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(host) && host !== allowedHost) fail(403, 'Host non autorizzato');
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('X-Frame-Options', 'DENY');
    if (!request.url.startsWith('/api/')) return;
    reply.header('Cache-Control', 'no-store');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      const origin = request.headers.origin;
      if (origin && URL.parse(origin)?.host !== host) fail(403, 'Origine non autorizzata');
      if (!request.headers['content-type']?.startsWith('application/json')) fail(415, 'Richiesto JSON');
    }
    if (!store) {
      if (!['/api/auth', '/api/auth/login'].includes(request.url)) fail(401, 'Sblocca il database');
      return;
    }
    const local = localUser();
    if (local) {
      if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.ip)) fail(403, 'Solo accesso locale');
      request.userId = local.id;
      return;
    }
    const token = request.cookies.studio_session;
    if (token) {
      const session = db.select().from(sessions).where(and(eq(sessions.id, digest(token)), gt(sessions.expires, Date.now()))).get();
      if (session) {
        request.userId = session.userId;
        if (!encrypted) db.update(sessions).set({ expires: Date.now() + sessionMinutes * 60000 }).where(eq(sessions.id, session.id)).run();
      }
    }
    if (!request.userId && !['/api/auth', '/api/auth/setup', '/api/auth/login'].includes(request.url)) fail(401, 'Accedi per continuare');
  });
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof z.ZodError) return reply.code(400).send({ message: error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`).join('; ') });
    const status = error.statusCode || 500;
    if (status >= 500) request.log.error({ code: error.code }, 'Errore interno');
    reply.code(status).send({ message: status >= 500 ? 'Errore interno' : error.message });
  });
  app.get('/studio-health', async (_request, reply) => reply.header('Cache-Control', 'no-store').send({ app: 'studio-odontoiatrico', ready: true }));
  app.get('/api/auth', async request => ({
    ...(encrypted && { encrypted: true, pinAvailable: Boolean(pinHash()), unlockedUntil }),
    setup: !encrypted && !db.select({ id: users.id }).from(users).get(),
    authenticated: Boolean(request.userId),
  }));
  app.post('/api/auth/setup', async (request, reply) => {
    const { password } = input.credentials.parse(request.body);
    if (db.select().from(users).get() || loginRunning) fail(409, 'Configurazione già avviata');
    loginRunning = true;
    try {
      const encoded = await hashSecret(password);
      const id = randomUUID();
      db.transaction(tx => {
        if (tx.select().from(users).get()) fail(409, 'Configurazione già completata');
        tx.insert(users).values({ id, password: encoded, created: now() }).run();
        log(id, 'auth.setup', null, tx);
      });
      newSession(id, reply);
      return reply.code(201).send({ authenticated: true });
    } finally { loginRunning = false; }
  });
  app.post('/api/auth/login', async (request, reply) => {
    if (encrypted) {
      const { password } = z.object({ password: z.string().max(256) }).parse(request.body);
      if (/^\d{4}$/.test(password)) {
        const hash = pinHash();
        if (!hash) fail(401, 'Inserisci la password del database');
        checkLoginLimit();
        loginRunning = true;
        try {
          if (!await argon2Verify({ hash, password }) || pinHash() !== hash) badLogin();
        } finally { loginRunning = false; }
      } else {
        unlockFile(z.string().min(12).parse(password));
        unlockedUntil = midnight();
      }
      db.delete(loginAttempts).run();
      const user = db.select().from(users).get();
      newSession(user.id, reply);
      log(user.id, 'auth.login');
      return { authenticated: true };
    }
    const { password } = input.credentials.parse(request.body);
    if (localUser()) fail(409, 'Accesso locale già attivo');
    checkLoginLimit();
    loginRunning = true;
    try {
      const user = db.select().from(users).get();
      if (!user || !await argon2Verify({ hash: user.password, password })) badLogin();
      if (db.select().from(users).where(and(eq(users.id, user.id), eq(users.password, user.password))).get() === undefined) fail(401, 'Ripeti l’accesso');
      db.delete(loginAttempts).run();
      newSession(user.id, reply);
      log(user.id, 'auth.login');
      return { authenticated: true };
    } finally { loginRunning = false; }
  });
  app.post('/api/auth/pin', async (request, reply) => {
    if (!encrypted) fail(409, 'Richiesto un database cifrato');
    if (loginRunning) fail(409, 'Accesso in corso');
    const { password, pin } = z.object({
      password: z.string().min(12).max(256), pin: z.string().regex(/^\d{4}$/).nullable(),
    }).parse(request.body);
    unlockFile(password);
    loginRunning = true;
    try {
      const value = pin === null ? null : await hashSecret(pin);
      if (Date.now() >= unlockedUntil) fail(401, 'Accedi di nuovo');
      db.transaction(tx => {
        tx.delete(settings).where(eq(settings.id, 'quick-pin')).run();
        if (value) tx.insert(settings).values({ id: 'quick-pin', value }).run();
        log(request.userId, value ? 'auth.pin.set' : 'auth.pin.remove', null, tx);
      });
      return reply.code(204).send();
    } finally { loginRunning = false; }
  });
  app.post('/api/auth/logout', async (request, reply) => {
    if (localUser()) return reply.code(204).send();
    db.delete(sessions).where(eq(sessions.id, digest(request.cookies.studio_session))).run();
    log(request.userId, 'auth.logout');
    return reply.clearCookie('studio_session', cookieOptions).code(204).send();
  });
  app.post('/api/auth/change', async (request, reply) => {
    if (accessMode() !== 'legacy') fail(409, 'Modifica PIN non disponibile');
    const { current, replacement } = z.object({ current: input.accessSecret, replacement: input.accessSecret }).parse(request.body);
    checkLoginLimit();
    loginRunning = true;
    try {
      const user = db.select().from(users).where(eq(users.id, request.userId)).get();
      if (!user || !await argon2Verify({ hash: user.password, password: current })) badLogin();
      const password = await hashSecret(replacement);
      db.transaction(tx => {
        if (!tx.update(users).set({ password }).where(and(eq(users.id, user.id), eq(users.password, user.password))).run().changes) {
          fail(409, 'Credenziale modificata in un’altra sessione');
        }
        tx.delete(sessions).where(eq(sessions.userId, user.id)).run();
        tx.delete(loginAttempts).run();
        log(user.id, 'auth.change', null, tx);
      });
      newSession(user.id, reply);
      return reply.code(204).send();
    } finally { loginRunning = false; }
  });

  const appointmentRows = (filter) => db.select({
    id: appointments.id, patientId: appointments.patientId, typeId: appointments.typeId, start: appointments.start,
    end: appointments.end, status: appointments.status, notes: appointments.notes, firstName: patients.firstName,
    lastName: patients.lastName, type: types.name, fictional: patients.fictional,
  }).from(appointments).innerJoin(patients, eq(appointments.patientId, patients.id))
    .innerJoin(types, eq(appointments.typeId, types.id)).where(and(isNull(appointments.deleted), filter)).orderBy(asc(appointments.start)).all();
  const visits = (rows, time = now()) => ({
    lastVisit: rows.filter(row => row.status === 'completed' && row.start <= time).at(-1)?.start ?? null,
    nextVisit: rows.find(row => row.start >= time && !gone(row.status) && row.status !== 'completed')?.start ?? null,
  });
  app.get('/api/patients', async request => {
    const query = z.object({
      q: z.string().max(150).default(''), status: z.enum(['active', 'archived', 'all']).default('active'),
      sort: z.enum(['lastName', 'firstName', 'birthDate', 'phone', 'email', 'lastVisit', 'nextVisit', 'status', 'created']).default('lastName'),
      order: z.enum(['asc', 'desc']).default('asc'), page: z.coerce.number().int().min(1).default(1),
      size: z.coerce.number().int().min(1).max(100).default(15),
    }).parse(request.query);
    const related = Map.groupBy(appointmentRows(), row => row.patientId);
    const time = now();
    const lower = query.q.trim().toLocaleLowerCase('it');
    const all = db.select().from(patients).where(query.status === 'all' ? undefined : eq(patients.status, query.status)).all()
      .filter(patient => !lower || [`${patient.firstName} ${patient.lastName}`, `${patient.lastName} ${patient.firstName}`, patient.taxCode, patient.phone, patient.email].some(item => item?.toLocaleLowerCase('it').includes(lower)))
      .map(patient => ({ ...patient, ...visits(related.get(patient.id) || [], time) }))
      .sort((a, b) => (query.order === 'asc' ? 1 : -1) * String(a[query.sort] || '').localeCompare(String(b[query.sort] || ''), 'it') || a.lastName.localeCompare(b.lastName, 'it'));
    return { total: all.length, items: all.slice((query.page - 1) * query.size, query.page * query.size) };
  });
  app.get('/api/patients/:id', async request => {
    const patient = getPatient(param(request));
    const rows = appointmentRows(eq(appointments.patientId, patient.id));
    return { ...patient, ...visits(rows), appointments: rows };
  });
  function savePatient(request, existing) {
    const { allowDuplicate, baseUpdated, ...data } = input.patientInput.parse(request.body);
    return db.transaction(tx => {
      if (baseUpdated && existing?.updated !== baseUpdated) fail(412, 'La scheda è stata aggiornata altrove. Riaprila prima di riprovare.');
      const duplicate = tx.select().from(patients).all().find(patient => patient.id !== existing?.id && (
        (data.taxCode && data.taxCode === patient.taxCode) ||
        (data.firstName.toLowerCase() === patient.firstName.toLowerCase() &&
          data.lastName.toLowerCase() === patient.lastName.toLowerCase() &&
          (!data.birthDate || !patient.birthDate || data.birthDate === patient.birthDate))
      ));
      if (duplicate && !allowDuplicate) fail(409, 'Possibile duplicato: controlla l’anagrafica prima di confermare.');
      const updated = new Date(Math.max(Date.now(), existing ? Date.parse(existing.updated) + 1 : 0)).toISOString();
      const current = { ...data, id: existing?.id ?? randomUUID(), fictional: existing?.fictional ?? 0, created: existing?.created ?? now(), updated };
      if (existing) tx.update(patients).set(current).where(eq(patients.id, current.id)).run();
      else tx.insert(patients).values(current).run();
      log(request.userId, existing ? 'patient.update' : 'patient.create', current.id, tx);
      return current;
    });
  }
  app.post('/api/patients', async (request, reply) => reply.code(201).send(savePatient(request)));
  app.put('/api/patients/:id', async request => savePatient(request, getPatient(param(request))));
  app.patch('/api/patients/:id/status', async request => {
    const patient = getPatient(param(request));
    const { status } = z.object({ status: z.enum(['active', 'archived']) }).parse(request.body);
    db.transaction(tx => {
      const updated = new Date(Math.max(Date.now(), Date.parse(patient.updated) + 1)).toISOString();
      tx.update(patients).set({ status, updated }).where(eq(patients.id, patient.id)).run();
      log(request.userId, `patient.${status}`, patient.id, tx);
    });
    return getPatient(patient.id);
  });
  app.get('/api/patients/:id/notes', async request => db.select().from(notes).where(eq(notes.patientId, getPatient(param(request)).id)).orderBy(desc(notes.created)).all());
  app.post('/api/patients/:id/notes', async (request, reply) => {
    const patient = getPatient(param(request));
    const value = { ...input.noteInput.parse(request.body), id: randomUUID(), patientId: patient.id, userId: request.userId, author: config().operator, created: now() };
    db.transaction(tx => {
      tx.insert(notes).values(value).run();
      log(request.userId, 'note.create', patient.id, tx);
    });
    return reply.code(201).send(value);
  });
  app.get('/api/appointment-types', async () => db.select().from(types).orderBy(asc(types.name)).all());
  function saveType(request, id) {
    const data = input.typeInput.parse(request.body);
    const duplicate = db.select().from(types).where(eq(types.name, data.name)).get();
    if (duplicate && duplicate.id !== id) fail(409, 'Tipologia già esistente');
    const result = { id: id ?? randomUUID(), name: data.name, archived: Number(data.archived) };
    if (id) {
      if (!db.update(types).set(result).where(eq(types.id, id)).run().changes) fail(404, 'Tipologia non trovata');
    } else db.insert(types).values(result).run();
    return result;
  }
  app.post('/api/appointment-types', async (request, reply) => reply.code(201).send(saveType(request)));
  app.put('/api/appointment-types/:id', async request => saveType(request, param(request)));
  app.get('/api/appointments', async request => {
    const query = z.object({ from: z.iso.datetime({ offset: true }).optional(), to: z.iso.datetime({ offset: true }).optional(), patientId: input.id.optional() }).parse(request.query);
    return appointmentRows(and(query.from ? gt(appointments.end, new Date(query.from).toISOString()) : undefined,
      query.to ? lt(appointments.start, new Date(query.to).toISOString()) : undefined, query.patientId ? eq(appointments.patientId, query.patientId) : undefined));
  });
  function saveAppointment(request, previous) {
    const value = input.appointmentInput.parse(request.body);
    return db.transaction(tx => {
      const patient = getPatient(value.patientId);
      const type = tx.select().from(types).where(eq(types.id, value.typeId)).get();
      if ((!type || type.archived) && previous?.typeId !== value.typeId) fail(400, 'Tipologia non disponibile');
      if (patient.status === 'archived' && previous?.patientId !== patient.id) fail(409, 'Il paziente è archiviato');
      const collision = !gone(value.status) && tx.select().from(appointments).where(and(
        isNull(appointments.deleted), ne(appointments.status, 'cancelled'), ne(appointments.status, 'absent'),
        lt(appointments.start, value.end), gt(appointments.end, value.start),
        previous ? ne(appointments.id, previous.id) : undefined,
      )).get();
      if (collision) fail(409, 'L’orario si sovrappone a un altro appuntamento');
      const result = { ...value, id: previous?.id ?? randomUUID(), created: previous?.created ?? now(), updated: now(), deleted: null };
      if (previous) tx.update(appointments).set(result).where(eq(appointments.id, result.id)).run();
      else tx.insert(appointments).values(result).run();
      log(request.userId, previous ? 'appointment.update' : 'appointment.create', result.id, tx);
      return result;
    });
  }
  app.post('/api/appointments', async (request, reply) => reply.code(201).send(saveAppointment(request)));
  app.put('/api/appointments/:id', async request => saveAppointment(request, getAppointment(param(request))));
  app.delete('/api/appointments/:id', async (request, reply) => {
    const appointment = getAppointment(param(request));
    db.transaction(tx => {
      tx.update(appointments).set({ deleted: now(), updated: now() }).where(eq(appointments.id, appointment.id)).run();
      log(request.userId, 'appointment.delete', appointment.id, tx);
    });
    return reply.code(204).send();
  });
  app.get('/api/dashboard', async () => {
    const localNow = DateTime.now().setZone(zone);
    const today = localNow.startOf('day');
    const time = now();
    const rows = appointmentRows();
    const active = rows.filter(row => !gone(row.status));
    const daily = rows.filter(row => row.start >= today.toUTC().toISO() && row.start < today.plus({ days: 1 }).toUTC().toISO());
    return {
      daily, today: daily.filter(row => !gone(row.status)).length,
      week: active.filter(row => row.start >= time && row.start < localNow.plus({ days: 7 }).toUTC().toISO()).length,
      active: db.select({ id: patients.id }).from(patients).where(eq(patients.status, 'active')).all().length,
      pending: active.filter(row => row.status === 'pending' && row.start >= time).length,
      next: active.find(row => row.start >= time && row.status !== 'completed') ?? null,
      recent: db.select().from(patients).orderBy(desc(patients.created)).limit(5).all(),
    };
  });

  const chartVersions = patientId => db.select({
    id: versions.id, number: versions.number, author: versions.author, created: versions.created,
  }).from(versions).innerJoin(odontograms, eq(versions.odontogramId, odontograms.id))
    .where(eq(odontograms.patientId, patientId)).orderBy(desc(versions.number)).all();
  function readChart(version) {
    return version ? db.select().from(teeth).where(eq(teeth.versionId, version.id)).orderBy(asc(teeth.fdi)).all().map(tooth => ({
      fdi: tooth.fdi,
      comment: tooth.comment,
      conditions: db.select().from(conditions).where(eq(conditions.toothId, tooth.id)).all().map(({ id, toothId, ...condition }) => ({
        ...condition, surfaces: db.select().from(surfaces).where(eq(surfaces.conditionId, id)).all().map(item => item.surface),
      })),
    })) : [];
  }
  const latestToothChange = () => store.sqlite.prepare(`
    SELECT c.fdi, MAX(v.created) AS created
    FROM odontogram_versions v JOIN odontogram_tooth_changes c ON c.versionId = v.id
    WHERE v.odontogramId = (SELECT odontogramId FROM odontogram_versions WHERE id = ?) AND v.number <= ?
    GROUP BY c.fdi
  `);
  function chartDates(version) {
    return version ? Object.fromEntries(latestToothChange().all(version.id, version.number).map(item => [item.fdi, item.created])) : {};
  }
  function changedTeeth(previous, next) {
    const fingerprint = tooth => JSON.stringify([tooth.comment, tooth.conditions.map(condition => JSON.stringify([
      condition.condition, condition.phase, condition.notes, condition.observed, [...condition.surfaces].sort(),
    ])).sort()]);
    const newer = new Map(next.map(tooth => [tooth.fdi, fingerprint(tooth)]));
    const older = new Map(previous.map(tooth => [tooth.fdi, fingerprint(tooth)]));
    return [...new Set([...older.keys(), ...newer.keys()])].filter(fdi => older.get(fdi) !== newer.get(fdi));
  }
  app.get('/api/patients/:id/odontogram', async request => {
    const history = chartVersions(getPatient(param(request)).id);
    const selected = z.object({ version: z.coerce.number().int().positive().optional() }).parse(request.query).version;
    const version = selected ? history.find(item => item.number === selected) ?? fail(404, 'Revisione non trovata') : history[0];
    return { history, version: version ?? null, teeth: readChart(version), toothDates: chartDates(version) };
  });
  app.put('/api/patients/:id/odontogram', async request => {
    const patient = getPatient(param(request));
    const value = input.chartInput.parse(request.body);
    return db.transaction(tx => {
      const history = chartVersions(patient.id);
      const previous = history[0];
      const latest = previous?.number ?? 0;
      if (latest !== value.baseVersion) fail(409, 'L’odontogramma è stato aggiornato in un’altra sessione. Riaprilo prima di salvare.');
      const entered = value.teeth.filter(tooth => tooth.conditions.length || tooth.comment);
      const priorTeeth = readChart(previous);
      const changed = changedTeeth(priorTeeth, entered);
      if (!changed.length) return { version: previous ?? null, teeth: priorTeeth, history, toothDates: chartDates(previous) };
      let chart = tx.select().from(odontograms).where(eq(odontograms.patientId, patient.id)).get();
      if (!chart) {
        chart = { id: randomUUID(), patientId: patient.id, created: now() };
        tx.insert(odontograms).values(chart).run();
      }
      const revision = { id: randomUUID(), odontogramId: chart.id, number: latest + 1, userId: request.userId, author: config().operator, created: now() };
      tx.insert(versions).values(revision).run();
      for (const tooth of entered) {
        const toothId = randomUUID();
        tx.insert(teeth).values({ id: toothId, versionId: revision.id, fdi: tooth.fdi, comment: tooth.comment }).run();
        for (const { surfaces: selected, ...condition } of tooth.conditions) {
          const conditionId = randomUUID();
          tx.insert(conditions).values({ ...condition, id: conditionId, toothId }).run();
          if (selected.length) tx.insert(surfaces).values(selected.map(surface => ({ conditionId, surface }))).run();
        }
      }
      tx.insert(toothChanges).values(changed.map(fdi => ({ versionId: revision.id, fdi }))).run();
      log(request.userId, 'odontogram.revision', revision.id, tx);
      return { version: revision, teeth: readChart(revision), history: [revision, ...history], toothDates: chartDates(revision) };
    });
  });
  app.get('/api/settings', async () => ({ ...config(), accessMode: accessMode(), databaseName: basename(store.file), automaticAvailable: Boolean(backupKey && backupKey.length >= 12) }));
  app.patch('/api/settings/agenda', async request => {
    const { workingHoursOnly } = z.object({ workingHoursOnly: z.boolean() }).parse(request.body);
    db.update(settings).set({ value: JSON.stringify({ ...config(), workingHoursOnly }) }).where(eq(settings.id, 'studio')).run();
    return { workingHoursOnly };
  });
  app.put('/api/settings', async request => {
    const value = { ...input.settingsInput.parse(request.body), workingHoursOnly: config().workingHoursOnly ?? false };
    if (value.autoBackup && !(backupKey && backupKey.length >= 12)) fail(400, 'Configura STUDIO_BACKUP_KEY per abilitare i backup automatici');
    db.transaction(tx => {
      tx.update(settings).set({ value: JSON.stringify(value) }).where(eq(settings.id, 'studio')).run();
      log(request.userId, 'settings.update', null, tx);
    });
    return { ...value, accessMode: accessMode(), databaseName: basename(store.file), automaticAvailable: Boolean(backupKey && backupKey.length >= 12) };
  });
  app.post('/api/backup', async (request, reply) => {
    const { password } = z.object({ password: backupPass }).parse(request.body);
    if (backupRunning) fail(409, 'Backup già in corso');
    backupRunning = true;
    try {
      log(request.userId, 'backup.export');
      return reply.type('application/octet-stream').header('Content-Disposition', 'attachment; filename="studio.studio-backup"').send(await makeBackup(store, directory, password));
    } finally { backupRunning = false; }
  });
  app.post('/api/backup/restore', { bodyLimit: 100 * 1024 * 1024 }, async (request, reply) => {
    const { password, confirmation, data } = z.object({ password: backupPass, confirmation: z.literal('RIPRISTINA'), data: z.base64() }).parse(request.body);
    if (backupRunning || loginRunning) fail(409, 'Operazione in corso, riprova');
    try { restoreBackup(store, directory, password, Buffer.from(data, 'base64')); }
    catch { fail(400, 'Backup non valido, incompatibile o password errata'); }
    unlockedUntil = 0;
    log(null, 'backup.restore');
    return reply.clearCookie('studio_session', cookieOptions).code(204).send();
  });
  let automaticJob;
  function runAutomaticBackup() {
    if (!store || backupRunning || !backupKey || backupKey.length < 12 || !config().autoBackup) return;
    backupRunning = true;
    automaticJob = autoBackup(store, directory, backupKey)
      .catch(() => app.log.error('Backup automatico non riuscito'))
      .finally(() => { backupRunning = false; automaticJob = undefined; });
  }
  const timer = setInterval(runAutomaticBackup, 60000).unref();
  app.addHook('onReady', async () => { runAutomaticBackup(); });
  app.addHook('onClose', async () => { clearInterval(timer); await automaticJob; store?.sqlite.close(); });
  if (staticFiles && existsSync(resolve('dist/index.html'))) {
    const csp = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
    const index = reply => reply.header('Content-Security-Policy', csp).type('text/html').send(createReadStream(resolve('dist/index.html')));
    const mime = { '.js': 'text/javascript', '.css': 'text/css', '.woff': 'font/woff', '.woff2': 'font/woff2', '.png': 'image/png' };
    for (const file of readdirSync(resolve('dist/assets'))) {
      if (!mime[extname(file)]) continue;
      app.get(`/assets/${file}`, async (_request, reply) => reply.type(mime[extname(file)]).header('Cache-Control', 'public, max-age=31536000, immutable').send(createReadStream(resolve('dist/assets', file))));
    }
    app.get('/', async (_request, reply) => index(reply));
    app.setNotFoundHandler((request, reply) => {
      if (request.method !== 'GET' || request.url.startsWith('/api/') || !request.headers.accept?.includes('text/html')) {
        return reply.code(404).send({ message: 'Risorsa non trovata' });
      }
      return index(reply);
    });
  }
  return app;
}
