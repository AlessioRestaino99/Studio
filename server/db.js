import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

const table = (name, columns) => sqliteTable(name, Object.fromEntries(
  columns.split(' ').map(column => {
    const [key, kind] = column.split(':');
    return [key, kind === 'i' ? integer(key) : text(key)];
  }),
));

export const users = table('users', 'id password created');
export const sessions = table('sessions', 'id userId expires:i');
export const loginAttempts = table('login_attempts', 'id created:i');
export const patients = table('patients', 'id firstName lastName birthDate sex taxCode phone email address city postalCode province notes status fictional:i created updated');
export const notes = table('patient_notes', 'id patientId userId author body created');
export const types = table('appointment_types', 'id name archived:i');
export const appointments = table('appointments', 'id patientId typeId start end status notes created updated deleted');
export const odontograms = table('odontograms', 'id patientId created');
export const versions = table('odontogram_versions', 'id odontogramId number:i userId author created');
export const teeth = table('teeth', 'id versionId fdi:i comment');
export const conditions = table('tooth_conditions', 'id toothId condition phase notes observed');
export const surfaces = table('tooth_condition_surfaces', 'conditionId surface');
export const audit = table('audit_logs', 'id userId action subject created');
export const settings = table('app_settings', 'id value');

export const defaultSettings = {
  name: 'Studio', operator: 'Operatore', logo: '', days: [1, 2, 3, 4, 5],
  opening: '08:00', closing: '19:00', duration: 30, theme: 'light', autoBackup: false,
};
export const defaultTypes = [
  'Prima visita', 'Visita di controllo', 'Igiene dentale', 'Otturazione', 'Estrazione',
  'Endodonzia', 'Implantologia', 'Ortodonzia', 'Urgenza', 'Altro',
];

export function openDatabase(directory, databaseFile) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const file = databaseFile ? resolve(databaseFile) : join(directory, 'studio.sqlite');
  if (databaseFile) mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const sqlite = new Database(file);
  const migrations = new URL('./migrations/', import.meta.url);
  const files = readdirSync(migrations).sort();
  let current;
  try {
    current = sqlite.pragma('user_version', { simple: true });
    const tables = sqlite.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(row => row.name);
    if (current > Number(files.at(-1).split('.')[0]) ||
        (current === 0 && tables.length > 0) ||
        (current > 0 && !['patients', 'odontogram_versions', 'app_settings'].every(name => tables.includes(name)))) {
      throw new Error('Il file selezionato non è un database Studio compatibile.');
    }
    sqlite.exec('PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000');
  } catch (error) {
    sqlite.close();
    throw error;
  }
  for (const filename of files) {
    const version = Number(filename.split('.')[0]);
    if (version <= current) continue;
    sqlite.exec('BEGIN IMMEDIATE');
    try {
      sqlite.exec(readFileSync(new URL(filename, migrations), 'utf8'));
      const db = drizzle(sqlite);
      if (version === 1) {
        db.insert(settings).values({ id: 'studio', value: JSON.stringify(defaultSettings) }).run();
        db.insert(types).values(defaultTypes.map(name => ({ id: randomUUID(), name, archived: 0 }))).run();
      }
      sqlite.exec(`PRAGMA user_version=${version}; COMMIT`);
    } catch (error) {
      sqlite.exec('ROLLBACK');
      sqlite.close();
      throw error;
    }
  }
  return { file, sqlite, db: drizzle(sqlite) };
}
