import { text } from 'node:stream/consumers';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createApp } from './app.js';
import { initializeDesktop, openDatabase } from './db.js';

if (process.platform !== 'win32') process.umask(0o077);
async function serve() {
  const config = process.env.STUDIO_CONFIG || '.env';
  if (existsSync(config)) process.loadEnvFile(config);
  const desktop = process.env.STUDIO_DESKTOP === '1';
  const work = process.env.STUDIO_DATA || './data';
  const databaseFile = desktop ? join(work, 'studio.sqlite') : process.env.STUDIO_DB_FILE;
  if (desktop && !existsSync(databaseFile)) throw new Error('Database di Studio non trovato');
  const app = await createApp({ databaseFile });
  const stopFile = join(work, 'studio-stop.txt');
  const portFile = join(work, 'studio-port.txt');
  let stopTimer;
  let closing = false;
  async function close() {
    if (closing) return;
    closing = true;
    clearInterval(stopTimer);
    if (desktop) {
      rmSync(stopFile, { force: true });
      rmSync(portFile, { force: true });
    }
    await app.close();
  }
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, close);
  try {
    const address = await app.listen({ host: desktop ? '127.0.0.1' : process.env.STUDIO_HOST || '127.0.0.1', port: Number(process.env.STUDIO_PORT || (desktop ? 0 : 3000)) });
    if (desktop) {
      writeFileSync(portFile, new URL(address).port, { mode: 0o600 });
      stopTimer = setInterval(() => { if (existsSync(stopFile)) void close(); }, 250).unref();
    }
    console.log(`Studio in ascolto su ${address}`);
  } catch (error) {
    await close();
    throw error;
  }
}
try {
  if (process.argv[2] === '--create-database') {
    const options = JSON.parse(await text(process.stdin));
    initializeDesktop(process.argv[3], options.password);
  } else if (process.argv[2] === '--initialize-default') {
    const directory = process.argv[3];
    if (!directory) throw new Error('Percorso del database predefinito mancante.');
    if (!existsSync(join(directory, 'studio.sqlite'))) openDatabase(directory).sqlite.close();
  } else {
    await serve();
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
