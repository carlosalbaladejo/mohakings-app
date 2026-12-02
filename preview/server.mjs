import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { isIPv4 } from 'node:net';
import { servePublications } from './publications.mjs';

const port = Number(process.env.MOHAKINGS_PORT ?? 8137);
const addresses = (process.env.MOHAKINGS_BIND ?? '127.0.0.1').split(',');
const privateIPv4 = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/;
if (!Number.isInteger(port) || port < 1024 || port > 65535 ||
    addresses.some(address => !isIPv4(address) || !privateIPv4.test(address))) {
  throw new Error('Configura un puerto local y direcciones IPv4 privadas concretas.');
}

const hosts = new Set(addresses.map(address => `${address}:${port}`));
if (hosts.has(`127.0.0.1:${port}`)) hosts.add(`localhost:${port}`);
const files = {
  '/admin.js': ['admin.js', 'text/javascript; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/presentation.js': ['presentation.js', 'text/javascript; charset=utf-8'],
  '/demo.js': ['demo.js', 'text/javascript; charset=utf-8'],
  '/awards.js': ['awards.js', 'text/javascript; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/saira-condensed-900.woff2': ['saira-condensed-900.woff2', 'font/woff2'],
  '/saira-condensed-OFL.txt': ['saira-condensed-OFL.txt', 'text/plain; charset=utf-8'],
  '/icon.svg': ['icon.svg', 'image/svg+xml'],
  '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
  '/mohakings-icon-96.png': ['mohakings-icon-96.png', 'image/png'],
  '/mohakings-icon-192.png': ['mohakings-icon-192.png', 'image/png'],
  '/mohakings-icon-512.png': ['mohakings-icon-512.png', 'image/png'],
  '/convocatoria.webp': ['convocatoria.webp', 'image/webp'],
  '/alineacion.webp': ['alineacion.webp', 'image/webp'],
  '/puntos.webp': ['puntos.webp', 'image/webp'],
  '/portraits.webp': ['portraits.webp', 'image/webp'],
  '/god-like-charge.webp': ['god-like-charge.webp', 'image/webp'],
  '/god-like-powered.webp': ['god-like-powered.webp', 'image/webp'],
  '/presi.webp': ['presi.webp', 'image/webp'],
  '/escudo-blanco.png': ['escudo-blanco.png', 'image/png'],
  '/escudo-negro.png': ['escudo-negro.png', 'image/png'],
};
const admin = ['admin.html', 'text/html; charset=utf-8'];
const page = ['index.html', 'text/html; charset=utf-8'];
const pagePath = /^\/(?:partidos(?:\/(?:\d{4}-\d{2}-\d{2}|jornada-[1-9]\d*))?\/?|clasificacion\/?)?$/;

async function serve(request, response) {
  if (!hosts.has(request.headers.host)) return response.writeHead(400).end();
  const path = request.url.split('?')[0];
  if (path.startsWith('/api/') || path.startsWith('/carteles/') || path.startsWith('/fotos/')) {
    try {
      return await servePublications(request, response, path);
    } catch (error) {
      console.error(error);
      if (!response.headersSent) response.writeHead(500);
      return response.end();
    }
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return response.writeHead(405, { Allow: 'GET, HEAD' }).end();
  }

  const portrait = /^\/portraits\/(?:[0-9]|1[0-5])\.webp$/.test(path) ? [path.slice(1), 'image/webp'] : null;
  const file = Object.hasOwn(files, path) ? files[path] : portrait ?? (path === '/login' ? admin : pagePath.test(path) ? page : null);
  if (!file) return response.writeHead(404).end('Página no encontrada');
  const [name, type] = file;
  try {
    const body = await readFile(new URL(`./public/${name}`, import.meta.url));
    response.writeHead(200, {
      'Content-Type': type,
      'Content-Length': body.length,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
}

for (const address of addresses) {
  createServer(serve).listen(port, address, () => console.log(`http://${address}:${port}/`));
}
