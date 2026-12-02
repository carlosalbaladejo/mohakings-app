import { invalidAwards, validAwards } from './public/awards.js';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { history, players } from './public/demo.js';
import { genericFields, genericFieldsError, publicationFeedItem } from '../shared/publication.mjs';

const directory = process.env.MOHAKINGS_STATE_DIR ?? join(homedir(), '.local/state/mohakings-preview');
mkdirSync(directory, { recursive: true, mode: 0o700 });
const passwordPath = join(directory, 'admin-password');
try {
  writeFileSync(passwordPath, randomBytes(15).toString('base64url') + '\n', { flag: 'wx', mode: 0o600 });
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
}
const digest = value => createHash('sha256').update(value).digest();
const password = digest(readFileSync(passwordPath, 'utf8').trim());
const database = new DatabaseSync(join(directory, 'publicaciones.sqlite'));
const archivePath = join(directory, 'league-archive.json');
let archive;
try {
  archive = JSON.parse(readFileSync(archivePath, 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const baselinePlayers = new Map([...players, ...(archive?.players ?? [])].map(player => [player.id, player]));
const firstNewId = Math.max(...baselinePlayers.keys()) + 1;
database.exec(`
  CREATE TABLE IF NOT EXISTS publications (
    kind TEXT NOT NULL, date TEXT NOT NULL, roster TEXT NOT NULL,
    image BLOB NOT NULL, image_type TEXT NOT NULL, revision TEXT NOT NULL,
    PRIMARY KEY (kind, date)
  )
`);
const columns = new Set(database.prepare('PRAGMA table_info(publications)').all().map(column => column.name));
for (const [name, type] of [['publication_order', 'INTEGER'], ['title', 'TEXT'], ['body', 'TEXT']]) {
  if (!columns.has(name)) database.exec(`ALTER TABLE publications ADD COLUMN ${name} ${type}`);
}

database.exec(`
  CREATE TABLE IF NOT EXISTS player_edits (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, image BLOB, image_type TEXT, revision TEXT
  );
  CREATE TABLE IF NOT EXISTS match_results (
    date TEXT PRIMARY KEY, sides TEXT NOT NULL
  );
`);
const feed = database.prepare(`
  SELECT kind, CASE WHEN kind != 'generica' THEN date END AS date, revision, title, body AS text
  FROM publications ORDER BY COALESCE(publication_order, rowid) DESC
`);
const readPost = database.prepare('SELECT kind, date, revision, title, body FROM publications WHERE revision = ?');
const editPost = database.prepare(`UPDATE publications SET roster = ?, title = ?, body = ?, image = ?,
  image_type = ?, revision = ? WHERE revision = ?`);
const deletePost = database.prepare('DELETE FROM publications WHERE revision = ?');
const readImage = database.prepare('SELECT image, image_type FROM publications WHERE revision = ?');
const readPhoto = database.prepare('SELECT image, image_type FROM player_edits WHERE revision = ?');
const readRoster = database.prepare('SELECT roster, revision FROM publications WHERE kind = ? AND date = ?');
const readAlignments = database.prepare("SELECT date FROM publications WHERE kind = 'alineacion'");
const readPointsDates = database.prepare("SELECT date FROM publications WHERE kind = 'puntos'");
const readEdits = database.prepare('SELECT id, name, revision FROM player_edits ORDER BY id');
const findPlayer = database.prepare('SELECT id FROM player_edits WHERE id = ?');
const nextPlayerId = database.prepare('SELECT MAX(COALESCE(MAX(id) + 1, ?), ?) AS id FROM player_edits');
const readResults = database.prepare('SELECT date, sides FROM match_results');
const readResult = database.prepare('SELECT sides FROM match_results WHERE date = ?');
const savePlayer = database.prepare(`
  INSERT INTO player_edits VALUES (?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET name = excluded.name, image = COALESCE(excluded.image, image),
    image_type = COALESCE(excluded.image_type, image_type), revision = COALESCE(excluded.revision, revision)
`);
const saveResult = database.prepare(`
  INSERT INTO match_results VALUES (?, ?) ON CONFLICT(date) DO UPDATE SET sides = excluded.sides
`);
const save = database.prepare(`
  INSERT INTO publications (kind, date, roster, image, image_type, revision, title, body, publication_order)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(COALESCE(publication_order, rowid)), 0) + 1 FROM publications))
  ON CONFLICT(kind, date) DO UPDATE SET roster = excluded.roster,
    image = excluded.image, image_type = excluded.image_type, revision = excluded.revision,
    publication_order = excluded.publication_order
`);
const kinds = ['convocatoria', 'alineacion', 'puntos'];
const baselineMatches = new Map((archive ? [] : history).map(match => [match.date, match.sides]));
const archiveRevisions = new Set(archive?.archivedRounds.map(round => round.revision));
const isPlayer = id => Number.isSafeInteger(id) && id >= 0 && (baselinePlayers.has(id) || Boolean(findPlayer.get(id)));
const sessions = new Map();
const sessionSeconds = 8 * 60 * 60;
const maxImageBytes = 8 * 1024 * 1024;

function validDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

function readTeamIds(roster) {
  if (!Array.isArray(roster) || roster.length !== 2 ||
      !roster.every(side => Array.isArray(side) && side.length === 8)) return null;
  const ids = roster.flat();
  return new Set(ids).size === 16 && ids.every(isPlayer) ? roster : null;
}

function catalog() {
  const roster = new Map(baselinePlayers);
  for (const { id, name, revision } of readEdits.all()) {
    const profile = roster.get(id);
    roster.set(id, { ...profile, id, name, photo: revision, photoUrl: revision ? null : profile?.photoUrl });
  }
  return roster;
}

function formatMatch(date, sides, roster) {
  const resolvedSides = sides.map(side => side.map(({ card, ...player }) => ({
    ...player, ...roster.get(player.id),
    yellow: player.yellow ?? Number(card === 'yellow'),
    red: player.red ?? Number(card === 'red'),
    late: player.late ?? false,
  })));
  return { date, sides: resolvedSides, score: resolvedSides.map(side => side.reduce((sum, player) => sum + player.goals, 0)) };
}

function league() {
  const roster = catalog();
  const matches = new Map(baselineMatches);
  for (const result of readResults.all()) matches.set(result.date, JSON.parse(result.sides));
  const previewDates = new Set(archive ? readPointsDates.all().map(row => row.date) : []);
  return {
    ...(archive ? { ...archive, live: true } : { statTotals: [] }),
    players: [...roster.values()],
    history: [...matches].sort(([a], [b]) => b.localeCompare(a)).map(([date, sides]) => formatMatch(date, sides, roster)),
    previewMatches: history.filter(match => previewDates.has(match.date) && !matches.has(match.date))
      .map(match => formatMatch(match.date, match.sides, roster)),
  };
}

function resultEntries(date) {
  const saved = readResult.get(date);
  if (saved) return JSON.parse(saved.sides);
  const baseline = baselineMatches.get(date);
  if (baseline) return baseline;
  const alignment = readRoster.get('alineacion', date);
  return alignment && JSON.parse(alignment.roster).map(side => side.map((id, slot) => ({
    id, slot, goals: 0, assists: 0, points: 0, yellow: 0, red: 0, late: false, marketValue: null,
  })));
}

function validStats(stats) {
  if (!Array.isArray(stats) || stats.length !== 2 ||
      !stats.every(side => Array.isArray(side) && side.length === 8)) return false;
  const items = stats.flat();
  if (new Set(items.map(item => item?.id)).size !== 16) return false;
  return items.every(item => item && (
    item.newName === undefined ? isPlayer(item.id) :
      Number.isSafeInteger(item.id) && item.id < 0 && typeof item.newName === 'string' &&
      item.newName.trim().length > 0 && item.newName.trim().length <= 60
  ) && ['goals', 'assists', 'yellow', 'red'].every(key => Number.isSafeInteger(item[key]) && item[key] >= 0 && item[key] <= 999) &&
    Number.isFinite(item.points) && Math.abs(item.points) <= 99999 && typeof item.late === 'boolean');
}

function persistResult(date, entries, stats) {
  const marketValues = new Map(entries.flat().map(player => [player.id, player.marketValue]));
  let newId = nextPlayerId.get(firstNewId, firstNewId).id;
  const sides = stats.map(side => side.map(({ id, newName, goals, assists, yellow, red, points, late, mvp, award }, slot) => {
    if (newName !== undefined) {
      id = newId++;
      savePlayer.run(id, newName.trim(), null, null, null);
    }
    return { id, slot, marketValue: marketValues.get(id) ?? null, goals, assists, yellow, red, points, late, ...(mvp ? { mvp } : {}), ...(award ? { award } : {}) };
  }));
  saveResult.run(date, JSON.stringify(sides));
}

function saveMatchPublication({ date, entries, stats, kind, roster, image, type, revision, previous }) {
  database.exec('BEGIN IMMEDIATE');
  try {
    if (previous) editPost.run(JSON.stringify(entries ? null : roster), null, null, image, type, revision, previous);
    else if (revision) save.run(kind, date, JSON.stringify(entries ? null : roster), image, type, revision, null, null);
    if (entries) persistResult(date, entries, stats);
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

function imageType(image) {
  if (image.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
  if (image.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'image/jpeg';
  if (image.toString('ascii', 0, 4) === 'RIFF' && image.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

async function readJson(request, maxBytes) {
  if (request.headers['content-type'] !== 'application/json') throw new Error('Formato de solicitud no válido.');
  const chunks = [];
  let length = 0;
  let oversized = false;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > maxBytes) oversized = true;
    if (!oversized) chunks.push(chunk);
  }
  if (oversized) throw new Error('La imagen supera los 8 MB.');
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new Error('Formato de solicitud no válido.');
  }
}

function json(response, status, value, headers = {}) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  }).end(JSON.stringify(value));
}

const cookie = (token, maxAge) => `mohakings_admin=${token}; HttpOnly; SameSite=Strict; Path=/api/admin; Max-Age=${maxAge}`;

export async function servePublications(request, response, path) {
  const { method } = request;
  if (path === '/api/carteles' && method === 'GET') {
    const rounds = archive?.archivedRounds.filter(round => round.revision)
      .map(({ round, date, revision }) => ({ kind: 'puntos', round, date, revision })) ?? [];
    return json(response, 200, [...feed.all().map(publicationFeedItem), ...rounds]);
  }
  if (path === '/api/liga' && method === 'GET') return json(response, 200, league());
  const imageMatch = /^\/(carteles|fotos)\/([a-f0-9]{32})$/.exec(path);
  if (imageMatch && (method === 'GET' || method === 'HEAD')) {
    const [, kind, revision] = imageMatch;
    let poster = (kind === 'carteles' ? readImage : readPhoto).get(revision);
    if (!poster && kind === 'carteles' && archiveRevisions.has(revision)) {
      const image = await readFile(join(directory, 'archive-media', revision));
      poster = { image, image_type: imageType(image) };
    }
    if (!poster) return response.writeHead(404).end();
    return response.writeHead(200, {
      'Content-Type': poster.image_type,
      'Content-Length': poster.image.length,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    }).end(method === 'HEAD' ? undefined : poster.image);
  }
  if (!path.startsWith('/api/admin/')) return response.writeHead(404).end();
  if (method === 'POST' && request.headers.origin !== `http://${request.headers.host}`) {
    return json(response, 403, { error: 'Origen no permitido.' });
  }

  if (path === '/api/admin/login' && method === 'POST') {
    let credentials;
    try {
      credentials = await readJson(request, 1024);
    } catch (error) {
      return json(response, 400, { error: error.message });
    }
    if (typeof credentials?.password !== 'string' || !timingSafeEqual(digest(credentials.password), password)) {
      return json(response, 401, { error: 'Contraseña incorrecta.' });
    }
    const now = Date.now();
    for (const [token, expiry] of sessions) if (expiry <= now) sessions.delete(token);
    const token = randomBytes(32).toString('hex');
    sessions.set(token, now + sessionSeconds * 1000);
    return json(response, 200, {}, { 'Set-Cookie': cookie(token, sessionSeconds) });
  }

  const token = /(?:^|; *)mohakings_admin=([a-f0-9]{64})(?:;|$)/.exec(request.headers.cookie ?? '')?.[1];
  if (!(sessions.get(token) > Date.now())) {
    return json(response, 401, { error: 'Entra como administrador para continuar.' });
  }
  if (path === '/api/admin/session' && method === 'GET') {
    const data = league();
    const available = new Set([...data.history.map(match => match.date), ...readAlignments.all().map(row => row.date)]);
    return json(response, 200, { ...data, dates: [...available].sort().reverse() });
  }
  if (path === '/api/admin/logout' && method === 'POST') {
    sessions.delete(token);
    return json(response, 200, {}, { 'Set-Cookie': cookie('', 0) });
  }
  if (path === '/api/admin/publicaciones' && method === 'GET') return json(response, 200, feed.all().map(publicationFeedItem));
  const publicationPath = '/api/admin/publicacion';
  const playerPath = '/api/admin/jugador';
  const resultPath = '/api/admin/resultado';
  const deletePath = '/api/admin/borrar-publicacion';
  if (![publicationPath, playerPath, resultPath, deletePath].includes(path)) return json(response, 404, { error: 'Página no encontrada.' });
  if (path === publicationPath && method === 'GET') {
    const query = new URLSearchParams(request.url.split('?')[1]);
    const kind = query.get('tipo');
    const date = query.get('fecha');
    if (!kinds.includes(kind) || !validDate(date)) return json(response, 400, { error: 'Tipo o fecha no válidos.' });
    const publication = readRoster.get(kind, date);
    if (kind === 'puntos') {
      const entries = resultEntries(date);
      if (!entries) return publication ? json(response, 200, { revision: publication.revision }) :
        json(response, 404, { error: 'No hay alineación para esa fecha.' });
      return json(response, 200, { ...formatMatch(date, entries, catalog()), revision: publication?.revision ?? null });
    }
    return json(response, 200, publication ? { roster: JSON.parse(publication.roster), revision: publication.revision } : null);
  }
  if (method !== 'POST') return response.writeHead(405, { Allow: 'GET, POST' }).end();

  let payload;
  try {
    payload = await readJson(request, Math.ceil(maxImageBytes / 3) * 4 + 32768);
  } catch (error) {
    return json(response, 400, { error: error.message });
  }
  const { kind, date, roster, poster, stats, id, name, photo, editRevision } = payload ?? {};
  if (path === deletePath) {
    if (typeof payload?.revision !== 'string' || !deletePost.run(payload.revision).changes) {
      return json(response, 404, { error: 'No se encontró la publicación.' });
    }
    return json(response, 200, {});
  }
  const editing = path === publicationPath && typeof editRevision === 'string';
  const previous = editing ? readPost.get(editRevision) : null;
  if (editing && (!previous || previous.kind !== kind || (kind !== 'generica' && previous.date !== date))) {
    return json(response, 409, { error: 'La publicación ha cambiado. Vuelve a abrirla.' });
  }
  if (path === playerPath) {
    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!isPlayer(id) || !cleanName || cleanName.length > 60) {
      return json(response, 400, { error: 'Introduce un nombre de hasta 60 caracteres.' });
    }
    const image = typeof photo === 'string' ? Buffer.from(photo, 'base64') : null;
    const type = image && imageType(image);
    if (photo != null && (!type || image.length > maxImageBytes)) {
      return json(response, 400, { error: 'Adjunta una foto JPG, PNG o WebP de hasta 8 MB.' });
    }
    savePlayer.run(id, cleanName, image, type, image ? randomBytes(16).toString('hex') : null);
    return json(response, 200, catalog().get(id));
  }

  if (path === publicationPath && kind === 'generica') {
    const fields = genericFields(payload);
    if (!fields) return json(response, 400, { error: genericFieldsError });
    const image = typeof poster === 'string' ? Buffer.from(poster, 'base64') :
      previous ? Buffer.from(readImage.get(editRevision).image) : Buffer.alloc(0);
    const type = imageType(image);
    if (!type || image.length > maxImageBytes) {
      return json(response, 400, { error: 'Adjunta una imagen JPG, PNG o WebP de hasta 8 MB.' });
    }
    const revision = previous && poster == null ? editRevision : randomBytes(16).toString('hex');
    if (previous) editPost.run('null', fields.title, fields.text, image, type, revision, editRevision);
    else save.run(kind, revision, 'null', image, type, revision, fields.title, fields.text);
    return json(response, 201, { revision });
  }

  const correction = path === resultPath;
  if (!validDate(date) || (!correction && !kinds.includes(kind))) {
    return json(response, 400, { error: 'Selecciona un tipo y una fecha válidos.' });
  }
  const posterOnly = kind === 'puntos' && previous && stats == null;
  const points = correction || (kind === 'puntos' && !posterOnly);
  const entries = points ? resultEntries(date) : null;
  if (points && (!entries || !validStats(stats))) {
    return json(response, 400, { error: 'Comprueba la alineación y las estadísticas de cada jugador.' });
  }
  if (points && !validAwards(stats.flat(), !correction || entries.flat().some(player => player.mvp))) {
    return json(response, 400, { error: invalidAwards });
  }
  if (correction) {
    if (!baselineMatches.has(date) && !readResult.get(date)) {
      return json(response, 400, { error: 'Publica primero el resultado del partido.' });
    }
    saveMatchPublication({ date, entries, stats });
    return json(response, 200, {});
  }
  if (!points && !posterOnly && !readTeamIds(roster)) {
    return json(response, 400, { error: 'Selecciona ocho jugadores distintos por equipo, sin repetir entre equipos.' });
  }
  const existing = previous ?? (points && readRoster.get(kind, date));
  const image = typeof poster === 'string' ? Buffer.from(poster, 'base64') :
    poster == null && existing ? Buffer.from(readImage.get(existing.revision).image) : Buffer.alloc(0);
  const type = imageType(image);
  if (!type || image.length > maxImageBytes) {
    return json(response, 400, { error: 'Adjunta una imagen JPG, PNG o WebP de hasta 8 MB.' });
  }
  const revision = previous && poster == null ? editRevision : randomBytes(16).toString('hex');
  saveMatchPublication({ date, entries, stats, kind, roster, image, type, revision, previous: previous?.revision });
  return json(response, 201, { revision });
}
