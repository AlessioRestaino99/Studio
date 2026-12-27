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
const hashes = {
  node: '247e9693d316da9857e44990e5e11709f596f18112251b8026ec6eed80bdf38a',
};
const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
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
    alias: { 'better-sqlite3': 'better-sqlite3-multiple-ciphers' },
    external: ['better-sqlite3-multiple-ciphers'],
    banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
    legalComments: 'eof',
  });
  await copyPackage('better-sqlite3-multiple-ciphers', ['package.json', 'LICENSE', 'lib', 'prebuilds/win32-x64.node']);
  const licences = join(stage, 'licenze');
  await mkdir(licences);
  await Promise.all([
    fetchFile(`https://nodejs.org/dist/v${nodeVersion}/win-x64/node.exe`, join(stage, 'StudioServer.exe'), 'sha256', hashes.node),
    fetchFile(`https://raw.githubusercontent.com/nodejs/node/v${nodeVersion}/LICENSE`, join(licences, 'Node.js.txt')),
  ]);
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
  if (process.platform === 'win32') {
    // Exercise the packaged runtime and native driver before shipping the installer.
    execFileSync(join(stage, 'StudioServer.exe'), [join(app, 'index.mjs'), '--create-database', join(temporary, 'check.sqlite')], {
      cwd: stage, input: JSON.stringify({ password: 'Test di installazione' }), windowsHide: true,
    });
  }
  const prefix = process.platform === 'win32' ? '/' : '-';
  execFileSync(nsis, [prefix + 'DSTAGE=' + stage, join(root, 'installer/Launcher.nsi')], { stdio: 'inherit' });
  execFileSync(nsis, [`${prefix}DVERSION=${version}`, `${prefix}DSTAGE=${stage}`, `${prefix}DOUTPUT=${output}`, join(root, 'installer/Studio.nsi')], { stdio: 'inherit' });
  const bytes = await readFile(output);
  await writeFile(`${output}.sha256`, `${createHash('sha256').update(bytes).digest('hex')}  Studio-Setup-${version}-x64.exe\n`);
  console.log(`${output} · ${((await stat(output)).size / 1024 / 1024).toFixed(1)} MiB`);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
