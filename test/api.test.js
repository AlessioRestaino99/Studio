import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import Database from 'better-sqlite3';
import { createApp } from '../server/app.js';

const password = 'Password di collaudo 2026';
const backupPassword = 'Chiave backup collaudo 2026';
async function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'studio-test-'));
  const options = { directory, staticFiles: false, backupKey: backupPassword };
  let app = await createApp(options);
  let cookie;
  const request = async (method, url, payload, expected = 200) => {
    const headers = { ...(cookie ? { cookie } : {}), ...(method !== 'GET' ? { 'content-type': 'application/json' } : {}) };
    const response = await app.inject({ method, url: `/api${url}`, headers, payload: method !== 'GET' ? JSON.stringify(payload ?? {}) : undefined });
    assert.equal(response.statusCode, expected, response.body.slice(0, 300));
    if (response.headers['set-cookie']) cookie = response.headers['set-cookie'].split(';')[0];
    return response;
  };
  t.after(async () => { await app.close(); rmSync(directory, { recursive: true, force: true }); });
  return {
    request, cookie: () => cookie, directory,
    setup: () => request('POST', '/auth/setup', { password }, 201),
    login: () => request('POST', '/auth/login', { password }),
    newPatient: async (name = 'Ada') => (await request('POST', '/patients', { firstName: name, lastName: 'Fittizia', birthDate: '1990-04-04' }, 201)).json(),
    restart: async () => { await app.close(); app = await createApp(options); cookie = undefined; },
    backupFiles: () => readdirSync(directory).filter(name => /^auto-.*\.studio-backup$/.test(name)),
  };
}
test('configurazione password, accesso, blocco accesso anonimo e logout', async t => {
  const f = await fixture(t);
  assert.deepEqual((await f.request('GET', '/auth')).json(), { setup: true, authenticated: false });
  await f.request('GET', '/patients', undefined, 401);
  await f.setup();
  assert.match(f.cookie(), /^studio_session=[a-zA-Z0-9_-]+$/);
  await f.request('POST', '/auth/setup', { password }, 409);
  await f.request('POST', '/auth/logout', {}, 204);
  await f.request('GET', '/settings', undefined, 401);
  await f.request('POST', '/auth/login', { password: 'Password volutamente errata' }, 401);
  await f.login();
  assert.equal((await f.request('GET', '/auth')).json().authenticated, true);
});
test('anagrafica, ricerca, duplicati, note, archiviazione e ripristino', async t => {
  const f = await fixture(t);
  await f.setup();
  const patient = await f.newPatient();
  await f.request('POST', '/patients', patient, 409);
  await f.request('PUT', `/patients/${patient.id}`, { ...patient, firstName: 'Adriana', email: 'demo@example.invalid' });
  const list = (await f.request('GET', '/patients?q=ADRIANA')).json();
  assert.equal(list.items[0].email, 'demo@example.invalid');
  await f.request('PUT', `/patients/${patient.id}`, { ...patient, firstName: 'Ada', baseUpdated: patient.updated }, 412);
  await f.request('POST', `/patients/${patient.id}/notes`, { body: 'Nota fittizia' }, 201);
  assert.equal((await f.request('GET', `/patients/${patient.id}/notes`)).json()[0].author, 'Operatore');
  await f.request('PATCH', `/patients/${patient.id}/status`, { status: 'archived' });
  assert.equal((await f.request('GET', '/patients')).json().total, 0);
  assert.equal((await f.request('GET', '/patients?status=archived')).json().total, 1);
  await f.request('PATCH', `/patients/${patient.id}/status`, { status: 'active' });
  assert.equal((await f.request('GET', '/patients')).json().total, 1);
});
test('appuntamenti: creazione, limiti, sovrapposizione, spostamento e cancellazione', async t => {
  const f = await fixture(t);
  await f.setup();
  const patient = await f.newPatient();
  const types = (await f.request('GET', '/appointment-types')).json();
  const value = { patientId: patient.id, typeId: types[0].id, start: '2026-04-10T09:00:00+02:00', end: '2026-04-10T09:30:00+02:00', status: 'confirmed' };
  const item = (await f.request('POST', '/appointments', value, 201)).json();
  assert.equal(item.start, '2026-04-10T07:00:00.000Z');
  await f.request('POST', '/appointments', value, 409);
  await f.request('POST', '/appointments', { ...value, end: value.start }, 400);
  const moved = { ...value, start: '2026-04-10T10:00:00+02:00', end: '2026-04-10T10:45:00+02:00' };
  await f.request('PUT', `/appointments/${item.id}`, moved);
  assert.equal((await f.request('GET', '/appointments')).json()[0].start, '2026-04-10T08:00:00.000Z');
  await f.request('POST', '/appointments', value, 201);
  await f.request('PUT', `/appointments/${item.id}`, { ...moved, status: 'cancelled' });
  await f.request('POST', '/appointments', moved, 201);
  await f.request('DELETE', `/appointments/${item.id}`, {}, 204);
  assert.equal((await f.request('GET', '/appointments')).json().length, 2);
});
test('odontogramma: superfici, revisioni immutabili, rettifica e riavvio', async t => {
  const f = await fixture(t);
  await f.setup();
  const patient = await f.newPatient();
  const url = `/patients/${patient.id}/odontogram`;
  assert.deepEqual((await f.request('GET', url)).json().teeth, []);
  const condition = { condition: 'decay', phase: 'observed', observed: '2026-04-10', notes: 'Dato fittizio', surfaces: ['O','P'] };
  const first = { baseVersion: 0, teeth: [{ fdi: 16, conditions: [condition], comment: 'Commento fittizio' }, { fdi: 21, conditions: [], comment: 'Dente senza rilevazione' }] };
  await f.request('PUT', url, { baseVersion: 0, teeth: [{ fdi: 16, conditions: [{ ...condition, surfaces: ['I'] }] }] }, 400);
  const saved = (await f.request('PUT', url, first)).json();
  assert.equal(saved.toothDates[16], saved.version.created);
  const unchanged = (await f.request('PUT', url, { ...first, baseVersion: 1 })).json();
  assert.equal(unchanged.history.length, 1);
  await f.request('PUT', url, first, 409);
  await f.request('PUT', url, { baseVersion: 1, teeth: [] });
  await f.restart();
  await f.login();
  assert.equal((await f.request('GET', `/patients/${patient.id}`)).json().firstName, 'Ada');
  const current = (await f.request('GET', url)).json();
  assert.equal(current.version.number, 2);
  assert.equal(current.history.length, 2);
  assert.deepEqual(current.teeth, []);
  assert.equal(current.toothDates[16], current.version.created);
  const historic = (await f.request('GET', `${url}?version=1`)).json().teeth;
  assert.deepEqual(historic[0].conditions[0].surfaces, ['O','P']);
  assert.equal(historic[0].comment, 'Commento fittizio');
  assert.deepEqual(historic[1], { fdi: 21, conditions: [], comment: 'Dente senza rilevazione' });
});
test('backup cifrato, errore atomico, ripristino e revoca delle sessioni', async t => {
  const f = await fixture(t);
  await f.setup();
  await f.newPatient();
  const encrypted = (await f.request('POST', '/backup', { password: backupPassword })).rawPayload;
  assert.equal(encrypted.subarray(0, 8).toString(), 'STUDIO1\0');
  assert.equal(encrypted.includes('Fittizia'), false);
  await f.newPatient('Bruna');
  const payload = { data: encrypted.toString('base64'), confirmation: 'RIPRISTINA', password: backupPassword };
  await f.request('POST', '/backup/restore', { ...payload, password: 'Chiave volutamente errata' }, 400);
  assert.equal((await f.request('GET', '/patients')).json().total, 2);
  await f.request('POST', '/backup/restore', payload, 204);
  await f.request('GET', '/patients', undefined, 401);
  await f.login();
  assert.equal((await f.request('GET', '/patients')).json().total, 1);
});
test('backup automatico al riavvio e una sola copia giornaliera', async t => {
  const f = await fixture(t);
  await f.setup();
  const settings = (await f.request('GET', '/settings')).json();
  await f.request('PUT', '/settings', { ...settings, autoBackup: true });
  await f.restart();
  await f.login();
  await f.restart();
  assert.equal(f.backupFiles().length, 1);
  await f.login();
  await f.restart();
  assert.equal(f.backupFiles().length, 1);
});
test('ripristino di un backup 1.0 conserva le rilevazioni e inizializza i commenti', async t => {
  const source = await fixture(t);
  const target = await fixture(t);
  await source.setup();
  await target.setup();
  const patient = await source.newPatient();
  const chart = `/patients/${patient.id}/odontogram`;
  await source.request('PUT', chart, { baseVersion: 0, teeth: [{ fdi: 11, conditions: [
    { condition: 'healthy', phase: 'observed', observed: '2026-04-10', surfaces: [] },
  ] }] });
  const previous = new Database(join(source.directory, 'studio.sqlite'));
  previous.exec('DROP TABLE odontogram_tooth_changes; ALTER TABLE teeth DROP COLUMN comment; PRAGMA user_version=1;');
  previous.prepare('UPDATE users SET password = ?').run('$argon2id$v=19$m=19456,t=2,p=1$YRR2k6W/gdF1w2xKjZLifQ$u1TZU1PbmEmUwD7MIEMbiQKRvjYREOiUCWqUtmAv9zA');
  previous.close();
  const encrypted = (await source.request('POST', '/backup', { password: backupPassword })).rawPayload;
  await target.request('POST', '/backup/restore', { data: encrypted.toString('base64'), confirmation: 'RIPRISTINA', password: backupPassword }, 204);
  await target.login();
  const result = (await target.request('GET', chart)).json();
  const restored = result.teeth[0];
  assert.equal(restored.conditions[0].condition, 'healthy');
  assert.equal(restored.comment, '');
  assert.equal(result.toothDates[11], result.version.created);
});
test('PIN con zero iniziale, cambio credenziale e blocco persistente dei tentativi', async t => {
  const f = await fixture(t);
  await f.request('POST', '/auth/setup', { password: '12345' }, 400);
  await f.request('POST', '/auth/setup', { password: '012345' }, 201);
  await f.request('POST', '/auth/change', { current: '012345', replacement: '654321' }, 204);
  await f.request('GET', '/settings');
  await f.request('POST', '/auth/logout', {}, 204);
  for (let attempt = 0; attempt < 8; attempt++) {
    await f.request('POST', '/auth/login', { password: '012345' }, 401);
  }
  await f.restart();
  await f.request('POST', '/auth/login', { password: '654321' }, 429);
});
test('selezione di file SQLite distinti e rifiuto di un file di altra applicazione', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'studio-db-test-'));
  const primary = await createApp({ directory, databaseFile: join(directory, 'Primo.sqlite'), staticFiles: false });
  const secondary = await createApp({ directory, databaseFile: join(directory, 'Secondo.sqlite'), staticFiles: false });
  t.after(async () => { await primary.close(); await secondary.close(); rmSync(directory, { recursive: true, force: true }); });
  assert.equal((await primary.inject({ method: 'POST', url: '/api/auth/setup', payload: { password: '012345' } })).statusCode, 201);
  assert.equal((await secondary.inject('/api/auth')).json().setup, true);
  const unrelated = join(directory, 'altro.sqlite');
  const other = new Database(unrelated);
  other.exec('CREATE TABLE other_data(id INTEGER)');
  other.close();
  await assert.rejects(createApp({ directory, databaseFile: unrelated }), /non è un database Studio/);
});
test('inizializzazione da installer crea il database senza sovrascriverlo durante un upgrade', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'studio-installer-default-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const initialize = () => execFileSync(process.execPath, ['server/index.js', '--initialize-default', directory]);
  initialize();
  const file = join(directory, 'studio.sqlite');
  const installed = new Database(file, { fileMustExist: true });
  try {
    assert.equal(installed.pragma('user_version', { simple: true }), 4);
    installed.prepare("UPDATE app_settings SET value = ? WHERE id = 'studio'").run('{"name":"Studio esistente"}');
    initialize();
    assert.equal(installed.prepare("SELECT value FROM app_settings WHERE id = 'studio'").get().value, '{"name":"Studio esistente"}');
  } finally { installed.close(); }
});

for (const encrypted of [true, false]) {
  test('database desktop ' + (encrypted ? 'cifrato' : 'senza password'), async t => {
    const directory = mkdtempSync(join(tmpdir(), 'studio-mode-'));
    const file = join(directory, 'studio.sqlite');
    const secret = "Città di prova ' 2026";
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const create = () => execFileSync(process.execPath, ['server/index.js', '--create-database', file],
      { input: JSON.stringify({ password: encrypted ? secret : '' }), stdio: 'pipe' });
    create();
    assert.throws(create);
    assert.equal(readFileSync(file).includes(Buffer.from('CREATE TABLE patients')), !encrypted);
    const app = await createApp({ directory, staticFiles: false });
    try {
      const auth = await app.inject('/api/auth');
      assert.equal(auth.json().authenticated, !encrypted);
      let headers = {};
      if (encrypted) {
        assert.equal((await app.inject('/api/patients')).statusCode, 401);
        const login = password => app.inject({ method: 'POST', url: '/api/auth/login', payload: { password } });
        assert.equal((await login('password errata')).statusCode, 401);
        const response = await login(secret);
        assert.equal(response.statusCode, 200);
        headers = { cookie: response.headers['set-cookie'].split(';')[0] };
      }
      const settings = () => app.inject({ url: '/api/settings', headers });
      assert.equal((await settings()).json().accessMode, encrypted ? 'encrypted' : 'open');
      assert.equal((await app.inject({ method: 'POST', url: '/api/desktop/choose', headers, payload: {} })).statusCode, 404);
      const backup = await app.inject({ method: 'POST', url: '/api/backup', headers, payload: { password: backupPassword } });
      assert.equal(backup.statusCode, 200);
      const restore = await app.inject({ method: 'POST', url: '/api/backup/restore', headers,
        payload: { password: backupPassword, confirmation: 'RIPRISTINA', data: backup.rawPayload.toString('base64') } });
      assert.equal(restore.statusCode, 204, restore.body);
      assert.equal((await settings()).statusCode, encrypted ? 401 : 200);
    } finally { await app.close(); }
  });
}

test('sessione fino alla mezzanotte italiana, PIN dopo Esci e password al nuovo giorno', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'studio-day-'));
  execFileSync(process.execPath, ['server/index.js', '--create-database', join(directory, 'studio.sqlite')],
    { input: JSON.stringify({ password }) });
  const app = await createApp({ directory, staticFiles: false });
  t.after(async () => { await app.close(); rmSync(directory, { recursive: true, force: true }); });
  const start = Date.parse('2026-07-14T07:00:00Z');
  t.mock.timers.enable({ apis: ['Date'], now: start });
  let headers = {};
  async function post(route, payload, expected) {
    const response = await app.inject({ method: 'POST', url: '/api/auth/' + route, payload, headers });
    assert.equal(response.statusCode, expected, response.body);
    if (response.headers['set-cookie']) headers = { cookie: response.headers['set-cookie'].split(';')[0] };
    return response;
  }
  const state = async () => (await app.inject({ url: '/api/auth', headers })).json();
  const pin = '0123';
  await post('login', { password: pin }, 401);
  const login = await post('login', { password }, 200);
  assert.match(login.headers['set-cookie'], /Expires=Tue, 14 Jul 2026 22:00:00 GMT/i);
  await post('pin', { password, pin: '123' }, 400);
  await post('pin', { password: 'password sbagliata', pin }, 401);
  await post('pin', { password, pin }, 204);
  t.mock.timers.setTime(start + 8 * 3600000);
  assert.equal((await state()).authenticated, true);
  await post('logout', {}, 204);
  assert.equal((await state()).authenticated, false);
  await post('login', { password: '1234' }, 401);
  await post('login', { password: pin }, 200);
  t.mock.timers.setTime(Date.parse('2026-07-14T22:00:00Z'));
  assert.equal((await state()).authenticated, false);
  await post('login', { password: pin }, 401);
  await post('login', { password }, 200);
  await post('pin', { password, pin: null }, 204);
  assert.equal((await state()).pinAvailable, false);
});
