import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const nsis = process.env.MAKENSIS || 'makensis';
const nodeVersion = '22.23.5';
const sqliteVersion = '12.11.1';
const hashes = {
  node: '247e9693d316da9857e44990e5e11709f596f18112251b8026ec6eed80bdf38a',
  sqlite: '927b34496e946dc7c9a45636a03a039df72f10191ccc4960b8616d1a9319e45b',
};
const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const lock = JSON.parse(await readFile(join(root, 'package-lock.json'), 'utf8'));
const dependencies = lock.packages;
const sqlitePackage = 'node_modules/better-sqlite3';
if (dependencies[sqlitePackage].version !== sqliteVersion) throw new Error('Aggiorna il binario SQLite Windows e il relativo SHA-256.');
const version = manifest.version;
const temporary = await mkdtemp(join(tmpdir(), 'studio-win-'));
const stage = join(temporary, 'stage');
const output = resolve(root, 'release', `Studio-Setup-${version}-x64.exe`);

async function fetchFile(url, target, algorithm, expected, encoding = 'hex') {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download non riuscito: ${url} (${response.status})`);
  const data = Buffer.from(await response.arrayBuffer());
  if (expected && createHash(algorithm).update(data).digest(encoding) !== expected) throw new Error(`Checksum non valido: ${url}`);
  await writeFile(target, data);
}

async function copyPackage(name, files) {
  const target = join(stage, 'node_modules', name);
  await mkdir(target, { recursive: true });
  for (const file of files) await cp(join(root, 'node_modules', name, file), join(target, file), { recursive: true });
}

async function unpackArchive(archive, target, args = []) {
  await mkdir(target, { recursive: true });
  execFileSync('tar', ['-xzf', archive, '-C', target, ...args], { stdio: 'inherit' });
}

try {
  const app = join(stage, 'app');
  await mkdir(app, { recursive: true });
  await mkdir(dirname(output), { recursive: true });
  await cp(join(root, 'dist'), join(stage, 'dist'), { recursive: true });
  await cp(join(root, 'server/migrations'), join(app, 'migrations'), { recursive: true });
  await cp(join(root, 'installer/Avvia-Studio.ps1'), join(stage, 'Avvia-Studio.ps1'));
  await cp(join(root, 'installer/Studio.ico'), join(stage, 'Studio.ico'));
  await build({
    entryPoints: [join(root, 'server/index.js')],
    outfile: join(app, 'index.mjs'),
    bundle: true, minify: true, platform: 'node', format: 'esm', target: 'node22',
    external: ['better-sqlite3'],
    banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
    legalComments: 'eof',
  });
  await Promise.all([
    copyPackage('better-sqlite3', ['package.json', 'LICENSE', 'lib']),
    copyPackage('bindings', ['package.json', 'LICENSE.md', 'bindings.js']),
    copyPackage('file-uri-to-path', ['package.json', 'LICENSE', 'index.js']),
  ]);
  const nodeArchive = join(temporary, 'sqlite.tar.gz');
  const licences = join(stage, 'licenze');
  await mkdir(licences);
  await Promise.all([
    fetchFile(`https://nodejs.org/dist/v${nodeVersion}/win-x64/node.exe`, join(stage, 'StudioServer.exe'), 'sha256', hashes.node),
    fetchFile(`https://github.com/WiseLibs/better-sqlite3/releases/download/v${sqliteVersion}/better-sqlite3-v${sqliteVersion}-node-v127-win32-x64.tar.gz`, nodeArchive, 'sha256', hashes.sqlite),
    fetchFile(`https://raw.githubusercontent.com/nodejs/node/v${nodeVersion}/LICENSE`, join(licences, 'Node.js.txt')),
  ]);
  await unpackArchive(nodeArchive, join(stage, sqlitePackage));
  const sources = ['fastify', 'drizzle-orm', 'zod', 'luxon', '@fastify/cookie', 'hash-wasm', '@fontsource/inter',
    'react', 'react-dom', 'react-hook-form', 'react-router', 'react-router-dom', 'date-fns', 'lucide-react',
    '@radix-ui/react-dialog', '@tanstack/react-query', 'class-variance-authority', 'tailwindcss'];
  for (const namespace of ['@fullcalendar', '@radix-ui', '@tanstack']) {
    for (const name of await readdir(join(root, 'node_modules', namespace))) sources.push(`${namespace}/${name}`);
  }
  for (const name of new Set(sources)) {
    const location = join(root, 'node_modules', name);
    for (const file of (await readdir(location)).filter(name => /^licen[cs]e(?:\.|$)/i.test(name))) {
      await cp(join(location, file), join(licences, `${name.replaceAll('/', '-')}-${file}`));
    }
  }
  const prefix = process.platform === 'win32' ? '/' : '-';
  execFileSync(nsis, [`${prefix}DVERSION=${version}`, `${prefix}DSTAGE=${stage}`, `${prefix}DOUTPUT=${output}`, join(root, 'installer/Studio.nsi')], { stdio: 'inherit' });
  const bytes = await readFile(output);
  await writeFile(`${output}.sha256`, `${createHash('sha256').update(bytes).digest('hex')}  Studio-Setup-${version}-x64.exe\n`);
  console.log(`${output} · ${((await stat(output)).size / 1024 / 1024).toFixed(1)} MiB`);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
