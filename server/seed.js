import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { eq } from 'drizzle-orm';
import { DateTime } from 'luxon';
import { openDatabase, users, patients, types, appointments, notes, odontograms, versions, teeth, conditions, surfaces, toothChanges } from './db.js';
import { statuses, zone } from '../shared/domain.js';

if (existsSync('.env')) process.loadEnvFile();
process.umask(0o077);
const real = resolve(process.env.STUDIO_DATA || './data');
const directory = resolve(process.env.STUDIO_DEMO_DATA || './data/demo');
if (real === directory) throw new Error('Il database dimostrativo deve essere separato.');
const { db, sqlite } = openDatabase(directory);
try {
  db.transaction(tx => {
    const user = tx.select().from(users).get();
    if (!user) throw new Error('Prima configura un operatore sul database demo con STUDIO_DATA=./data/demo npm start.');
    if (tx.select().from(patients).where(eq(patients.fictional, 0)).get()) throw new Error('Il database contiene anagrafiche non dimostrative.');
    if (tx.select().from(patients).get()) throw new Error('Dati dimostrativi già presenti.');
    const visitTypes = tx.select().from(types).all();
    const date = DateTime.now().setZone(zone).startOf('day');
    const timestamp = date.toUTC().toISO();
    const states = Object.keys(statuses);
    for (let index = 0; index < 20; index++) {
      const patientId = randomUUID();
      const number = String(index + 1).padStart(2, '0');
      tx.insert(patients).values({ id: patientId, firstName: 'Paziente fittizio', lastName: `Demo ${number}`, birthDate: date.minus({ years: 22 + index }).toISODate(), email: `demo${number}@example.invalid`, status: 'active', fictional: 1, created: timestamp, updated: timestamp }).run();
      tx.insert(notes).values({ id: randomUUID(), patientId, userId: user.id, author: 'Operatore demo', body: 'Nota dimostrativa: nessun dato clinico reale.', created: timestamp }).run();
      for (let offset = 0; offset < 2; offset++) {
        const start = date.plus({ days: index - 8, hours: 9 + offset * 3 });
        tx.insert(appointments).values({ id: randomUUID(), patientId, typeId: visitTypes[(index + offset) % visitTypes.length].id, start: start.toUTC().toISO(), end: start.plus({ minutes: 30 + offset * 15 }).toUTC().toISO(), status: states[(index + offset) % states.length], notes: 'Visita fittizia', created: timestamp, updated: timestamp }).run();
      }
      const odontogramId = randomUUID(), versionId = randomUUID(), toothId = randomUUID(), conditionId = randomUUID();
      tx.insert(odontograms).values({ id: odontogramId, patientId, created: timestamp }).run();
      tx.insert(versions).values({ id: versionId, odontogramId, number: 1, userId: user.id, author: 'Operatore demo', created: timestamp }).run();
      const fdi = [16, 26, 36, 46][index % 4];
      tx.insert(teeth).values({ id: toothId, versionId, fdi }).run();
      tx.insert(toothChanges).values({ versionId, fdi }).run();
      tx.insert(conditions).values({ id: conditionId, toothId, condition: ['decay','filling','sealant'][index % 3], phase: index % 3 ? 'performed' : 'observed', notes: 'Rilevazione fittizia', observed: date.toISODate() }).run();
      tx.insert(surfaces).values({ conditionId, surface: 'O' }).run();
    }
  });
  console.log(`Inseriti 20 pazienti fittizi e 40 appuntamenti in ${directory}`);
} finally {
  sqlite.close();
}
