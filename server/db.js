import Database from 'better-sqlite3-multiple-ciphers';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { openSync, closeSync, readSync, existsSync, copyFileSync, constants, unlinkSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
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
export const toothChanges = table('odontogram_tooth_changes', 'versionId fdi:i');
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

export function backfillToothChanges(sqlite) {
  sqlite.exec(`
    WITH snapshots AS MATERIALIZED (
      SELECT t.id, t.versionId, t.fdi, json_array(t.comment, (
        SELECT json_group_array(payload) FROM (
          SELECT json_array(c.condition, c.phase, c.notes, c.observed, (
            SELECT group_concat(surface, '') FROM (
              SELECT surface FROM tooth_condition_surfaces WHERE conditionId = c.id ORDER BY surface
            )
          )) AS payload FROM tooth_conditions c WHERE c.toothId = t.id ORDER BY payload
        )
      )) AS fingerprint FROM teeth t
    )
    INSERT INTO odontogram_tooth_changes(versionId, fdi)
    SELECT newer.versionId, newer.fdi
    FROM snapshots newer
    JOIN odontogram_versions v ON v.id = newer.versionId
    LEFT JOIN odontogram_versions previous ON previous.odontogramId = v.odontogramId AND previous.number = v.number - 1
    LEFT JOIN snapshots older ON older.versionId = previous.id AND older.fdi = newer.fdi
    WHERE older.id IS NULL OR older.fingerprint <> newer.fingerprint
    UNION ALL
    SELECT next.id, older.fdi
    FROM snapshots older
    JOIN odontogram_versions v ON v.id = older.versionId
    JOIN odontogram_versions next ON next.odontogramId = v.odontogramId AND next.number = v.number + 1
    WHERE NOT EXISTS (SELECT 1 FROM snapshots newer WHERE newer.versionId = next.id AND newer.fdi = older.fdi);
  `);
}


export function needsKey(file) {
  if (!existsSync(file)) return false;
  const fd = openSync(file, 'r');
  try {
    const header = Buffer.alloc(16);
    return readSync(fd, header) > 0 && header.toString() !== 'SQLite format 3\0';
  } finally { closeSync(fd); }
}

// Publish only a fully initialized file. A concurrent creator must never be overwritten.
export function initializeDesktop(file, password) {
  if (typeof password !== 'string' || (password && (password.trim().length < 12 || password.length > 256))) {
    throw new Error('Password non valida');
  }
  mkdirSync(dirname(file), { recursive: true });
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    const { sqlite } = openDatabase(dirname(file), temp, password);
    try {
      sqlite.prepare('INSERT INTO users (id,password,created) VALUES (?,?,?)')
        .run(randomUUID(), password ? 'file-key' : 'local-open', new Date().toISOString());
      sqlite.pragma('wal_checkpoint(TRUNCATE)');
    } finally { sqlite.close(); }
    copyFileSync(temp, file, constants.COPYFILE_EXCL);
  } finally { if (existsSync(temp)) unlinkSync(temp); }
}

export function openDatabase(directory, databaseFile, password) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const file = databaseFile ? resolve(databaseFile) : join(directory, 'studio.sqlite');
  if (databaseFile) mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const sqlite = new Database(file);
  const migrations = new URL('./migrations/', import.meta.url);
  const files = readdirSync(migrations).sort();
  let current;
  try {
    if (password) {
      sqlite.pragma("cipher='sqlcipher'");
      const key = Buffer.from(password);
      try { sqlite.key(key); } finally { key.fill(0); }
      sqlite.pragma('temp_store=MEMORY');
    }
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
      if (version === 4) backfillToothChanges(sqlite);
      sqlite.exec(`PRAGMA user_version=${version}; COMMIT`);
    } catch (error) {
      sqlite.exec('ROLLBACK');
      sqlite.close();
      throw error;
    }
  }
  return { file, sqlite, db: drizzle(sqlite) };
}
