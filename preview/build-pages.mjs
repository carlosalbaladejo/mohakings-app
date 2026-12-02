import { copyFile, lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { history } from './public/demo.js';

const destination = process.argv[2];
if (!destination) throw new Error('Usage: node preview/build-pages.mjs NEW_OUTPUT_DIRECTORY');
const output = resolve(destination);
const publicFile = name => new URL(`./public/${name}`, import.meta.url);
const runtimeFiles = [
  'app.js', 'admin.js', 'browser-demo.js', 'demo.js', 'awards.js', 'presentation.js', 'styles.css',
  'manifest.webmanifest', 'mohakings-icon-96.png', 'mohakings-icon-192.png', 'mohakings-icon-512.png',
  'escudo-blanco.png', 'escudo-negro.png', 'presi.webp', 'portraits.webp',
  'saira-condensed-900.woff2', 'saira-condensed-OFL.txt',
  'convocatoria.webp', 'alineacion.webp', 'puntos.webp',
  'god-like-charge.webp', 'god-like-powered.webp',
];

for (const name of [...runtimeFiles, 'index.html', 'admin.html']) {
  const file = await lstat(publicFile(name));
  if (!file.isFile() || file.size > 100 * 1024 * 1024) throw new Error(`Invalid Pages asset: ${name}`);
}
const demoPage = html => html.replace('<html lang="es">', '<html lang="es" data-static-preview>');
const notice = 'Modo prueba: las publicaciones solo se guardan en este navegador.';
const shell = demoPage(await readFile(publicFile('index.html'), 'utf8'))
  .replace('href="login"', 'href="login/"')
  .replace('</header>', `</header>\n  <aside class="frame demo-banner demo-site-banner">${notice}</aside>`);
if (!shell.includes('<base href="/">')) throw new Error('Missing base URL in app shell');
const login = demoPage(await readFile(publicFile('admin.html'), 'utf8'))
  .replace('<base href="/">', '<base href="../">')
  .replace('<h1>Administración</h1>', `<h1>Administración</h1>\n    <aside class="demo-banner">${notice} No se comparten ni cambian la versión pública.</aside>`)
  .replace(/\s*<label>Contraseña <input [^>]+><\/label>/u, '')
  .replace('type="submit">Entrar</button>', 'type="submit">Entrar en modo prueba</button>');

await mkdir(output);
await Promise.all(runtimeFiles.map(name => copyFile(publicFile(name), join(output, name))));
// On Pages, derive the installed app identity from its project start URL.
const manifestPath = join(output, 'manifest.webmanifest');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
delete manifest.id;
await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');

await writeFile(join(output, '.nojekyll'), '');
await writeFile(join(output, '404.html'), '<!doctype html><html lang="es"><meta charset="utf-8"><title>Página no encontrada</title><h1>Página no encontrada</h1>');
for (const route of ['', 'partidos', 'clasificacion', ...history.map(match => `partidos/${match.date}`)]) {
  const depth = route ? route.split('/').length : 0;
  const directory = join(output, route);
  if (depth) await mkdir(directory, { recursive: true });
  const base = depth ? '../'.repeat(depth) : './';
  await writeFile(join(directory, 'index.html'), shell.replace('<base href="/">', `<base href="${base}">`));
}
await mkdir(join(output, 'login'));
await writeFile(join(output, 'login/index.html'), login);
