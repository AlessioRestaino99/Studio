import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import Database from 'better-sqlite3';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, renameSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { backfillToothChanges } from './db.js';

const magic = Buffer.from('STUDIO1\0');
const keyFor = (password, salt) => scryptSync(password, salt, 32, { N: 32768, maxmem: 64 * 1024 * 1024 });

export async function makeBackup(store, directory, password) {
  const temporary = mkdtempSync(join(directory, '.backup-'));
  try {
    const target = join(temporary, 'snapshot.sqlite');
    await store.sqlite.backup(target);
    const salt = randomBytes(16);
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', keyFor(password, salt), nonce);
    cipher.setAAD(magic);
    const encrypted = Buffer.concat([cipher.update(readFileSync(target)), cipher.final()]);
    return Buffer.concat([magic, salt, nonce, cipher.getAuthTag(), encrypted]);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

export function restoreBackup(store, directory, password, encrypted) {
  if (encrypted.length < 52 || !encrypted.subarray(0, 8).equals(magic)) throw new Error('Formato backup non valido');
  const decipher = createDecipheriv('aes-256-gcm', keyFor(password, encrypted.subarray(8, 24)), encrypted.subarray(24, 36));
  decipher.setAAD(magic);
  decipher.setAuthTag(encrypted.subarray(36, 52));
  const data = Buffer.concat([decipher.update(encrypted.subarray(52)), decipher.final()]);
  const temporary = mkdtempSync(join(directory, '.restore-'));
  try {
    const target = join(temporary, 'snapshot.sqlite');
    writeFileSync(target, data, { mode: 0o600 });
    const snapshot = new Database(target, { readonly: true, fileMustExist: true });
    let version;
    try {
      snapshot.pragma('trusted_schema=OFF');
      version = snapshot.pragma('user_version', { simple: true });
      const current = store.sqlite.pragma('user_version', { simple: true });
      if (snapshot.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' ||
          snapshot.prepare('PRAGMA foreign_key_check').all().length ||
          ![1, 2, 3, 4].includes(version) || version > current) {
        throw new Error('Database incompatibile');
      }
    } finally {
      snapshot.close();
    }
    const tables = ['users', 'patients', 'patient_notes', 'appointment_types', 'appointments', 'odontograms', 'odontogram_versions', 'teeth', 'tooth_conditions', 'tooth_condition_surfaces', 'audit_logs', 'app_settings'];
    if (version >= 4) tables.push('odontogram_tooth_changes');
    const sqlite = store.sqlite;
    sqlite.prepare('ATTACH DATABASE ? AS snapshot').run(target);
    try {
      sqlite.exec('BEGIN IMMEDIATE');
      sqlite.exec('DELETE FROM sessions; DELETE FROM login_attempts');
      if (version < 4) sqlite.exec('DELETE FROM odontogram_tooth_changes');
      for (const table of [...tables].reverse()) sqlite.exec(`DELETE FROM main.${table}`);
      for (const table of tables) {
        const columns = table === 'teeth' && version === 1 ? "id, versionId, fdi, ''" : '*';
        sqlite.exec(`INSERT INTO main.${table} SELECT ${columns} FROM snapshot.${table}`);
      }
      if (version < 4) backfillToothChanges(sqlite);
      sqlite.exec('COMMIT');
    } catch (error) {
      if (sqlite.inTransaction) sqlite.exec('ROLLBACK');
      throw error;
    } finally {
      sqlite.exec('DETACH DATABASE snapshot');
    }
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

export async function autoBackup(store, directory, password) {
  const name = `auto-${new Date().toISOString().slice(0, 10)}.studio-backup`;
  if (readdirSync(directory).includes(name)) return;
  const target = join(directory, name);
  writeFileSync(`${target}.tmp`, await makeBackup(store, directory, password), { mode: 0o600 });
  renameSync(`${target}.tmp`, target);
  const automatic = readdirSync(directory).filter(file => /^auto-\d{4}-\d{2}-\d{2}\.studio-backup$/.test(file)).sort();
  for (const file of automatic.slice(0, -14)) rmSync(join(directory, file));
}
