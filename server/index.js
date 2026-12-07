import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createApp } from './app.js';

const config = process.env.STUDIO_CONFIG || '.env';
if (existsSync(config)) process.loadEnvFile(config);
if (process.platform !== 'win32') process.umask(0o077);
const desktop = process.env.STUDIO_DESKTOP === '1';
const app = await createApp();
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => app.close());
try {
  const address = await app.listen({ host: desktop ? '127.0.0.1' : process.env.STUDIO_HOST || '127.0.0.1', port: Number(process.env.STUDIO_PORT || (desktop ? 0 : 3000)) });
  if (desktop) writeFileSync(join(process.env.STUDIO_DATA || './data', 'studio-port.txt'), new URL(address).port, { mode: 0o600 });
  console.log(`Studio in ascolto su ${address}`);
} catch (error) {
  await app.close();
  console.error(error.message);
  process.exitCode = 1;
}
