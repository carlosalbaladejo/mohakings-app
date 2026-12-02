import { invalidAwards, validAwards } from '../preview/public/awards.js';
import { genericFields, genericFieldsError, publicationFeedItem } from '../shared/publication.mjs';

const kinds = ['convocatoria', 'alineacion', 'puntos'];
const maxImageBytes = 8 * 1024 * 1024;
const mediaPartSize = 1024 * 1024;
const sessionSeconds = 8 * 60 * 60;
const encoder = new TextEncoder();
const cookieName = '__Host-mohakings_admin';
const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
};
const htmlPolicy = "default-src 'self'; img-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers: { ...securityHeaders, 'Cache-Control': 'no-store', ...headers } });
}

function fail(status, message) {
  throw new RequestError(status, message);
}

function validDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

async function parseBody(request, limit) {
  if (request.headers.get('Content-Type') !== 'application/json' || !request.body) {
    fail(400, 'Formato de solicitud no válido.');
  }
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let length = 0;
  let input = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > limit) {
      await reader.cancel();
      fail(413, 'La solicitud es demasiado grande.');
    }
    input += decoder.decode(value, { stream: true });
  }
  try {
    return JSON.parse(input + decoder.decode());
  } catch {
    fail(400, 'Formato de solicitud no válido.');
  }
}

function imageType(bytes) {
  const startsWith = (signature, offset = 0) => signature.every((byte, index) => bytes[offset + index] === byte);
  if (startsWith([137, 80, 78, 71, 13, 10, 26, 10])) return 'image/png';
  if (startsWith([255, 216, 255])) return 'image/jpeg';
  if (startsWith([82, 73, 70, 70]) && startsWith([87, 69, 66, 80], 8)) return 'image/webp';
  return null;
}

function readImage(encoded) {
  let bytes;
  if (typeof encoded === 'string') {
    try {
      bytes = Uint8Array.fromBase64(encoded);
    } catch {
      fail(400, 'Adjunta una imagen JPG, PNG o WebP de hasta 8 MB.');
    }
  }
  const type = bytes && imageType(bytes);
  if (!type || bytes.byteLength > maxImageBytes) fail(400, 'Adjunta una imagen JPG, PNG o WebP de hasta 8 MB.');
  return { type, bytes };
}

function randomHex(bytes) {
  return crypto.getRandomValues(new Uint8Array(bytes)).toHex();
}

async function sha256(value) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))).toHex();
}

function sessionCookie(token, age) {
  return `${cookieName}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${age}`;
}

async function login(request, env) {
  if (!/^[a-f0-9]{64}$/.test(env.ADMIN_PASSWORD_HASH ?? '')) {
    fail(503, 'El acceso de administración todavía no está configurado.');
  }
  const { success } = await env.LOGIN_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'local' });
  if (!success) fail(429, 'Demasiados intentos. Espera un minuto.');
  const input = await parseBody(request, 1024);
  const candidate = await sha256(typeof input?.password === 'string' ? input.password : '');
  if (!crypto.subtle.timingSafeEqual(encoder.encode(candidate), encoder.encode(env.ADMIN_PASSWORD_HASH))) {
    fail(401, 'Contraseña incorrecta.');
  }

  const token = randomHex(32);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires <= ?').bind(now),
    env.DB.prepare('INSERT INTO sessions VALUES (?, ?)').bind(await sha256(token), now + sessionSeconds * 1000),
  ]);
  return json({}, 200, { 'Set-Cookie': sessionCookie(token, sessionSeconds) });
}

async function requireSession(request, db) {
  const token = /(?:^|; *)__Host-mohakings_admin=([a-f0-9]{64})(?:;|$)/.exec(request.headers.get('Cookie') ?? '')?.[1];
  if (!token) fail(401, 'Entra como administrador para continuar.');
  const hash = await sha256(token);
  const session = await db.prepare('SELECT 1 FROM sessions WHERE token_hash = ? AND expires > ?').bind(hash, Date.now()).first();
  if (!session) fail(401, 'Entra como administrador para continuar.');
  return hash;
}

const playerColumns = 'id, name, photo, opening_matches, opening_points, opening_value, opening_average';
const playersQuery = `SELECT ${playerColumns} FROM players ORDER BY id`;
const matchesQuery = 'SELECT date, sides FROM matches ORDER BY date DESC';

function formatPlayer(row) {
  const { id, name, photo, opening_matches: matches, opening_points: points,
    opening_value: value, opening_average: average } = row;
  const player = { id, name, photo, useInitials: true };
  if (matches) {
    player.opening = { matches, points, value, average };
    player.photoUrl = photo ? null : `portraits/${id % 16}.webp`;
  }
  return player;
}

function catalog(rows) {
  return rows.map(formatPlayer);
}

function formatMatch(date, sides, players) {
  const teams = sides.map(side => side.map(player => ({ ...player, ...players.get(player.id) })));
  return { date, sides: teams, score: teams.map(side => side.reduce((sum, player) => sum + player.goals, 0)) };
}

async function league(db, includeAlignmentDates) {
  const queries = [db.prepare(playersQuery), db.prepare(matchesQuery)];
  if (includeAlignmentDates) queries.push(db.prepare("SELECT date FROM publications WHERE kind = 'alineacion'"));
  const [roster, matches, alignments] = await db.batch(queries);
  const players = catalog(roster.results);
  const byId = new Map(players.map(player => [player.id, player]));
  const history = matches.results.map(row => formatMatch(row.date, JSON.parse(row.sides), byId));
  const result = { live: true, players, history };
  if (alignments) {
    result.dates = [...new Set([...history.map(row => row.date), ...alignments.results.map(row => row.date)])].sort().reverse();
  } else {
    const [archive, totals, metadata] = await db.batch([db.prepare(`
      WITH rounds AS (SELECT round FROM archived_rounds UNION SELECT round FROM archived_scores)
      SELECT rounds.round, date, revision, sides, white_goals, black_goals
      FROM rounds
      LEFT JOIN archived_rounds USING (round)
      LEFT JOIN archived_scores USING (round)
      ORDER BY rounds.round DESC
    `), db.prepare('SELECT COALESCE(player_id, source_key) AS id, name, goals, assists FROM stat_totals'),
    db.prepare("SELECT value FROM league_metadata WHERE key = 'stats_since'")]);
    result.archivedRounds = archive.results.map(({ sides, white_goals, black_goals, ...round }) => ({
      ...round,
      sides: sides ? JSON.parse(sides) : [],
      score: white_goals === null ? null : [white_goals, black_goals],
    }));
    result.statTotals = totals.results;
    result.statsSince = metadata.results[0]?.value ?? null;
  }
  return result;
}

function publicationQuery(db, kind, date) {
  return db.prepare('SELECT roster, revision FROM publications WHERE kind = ? AND date = ?').bind(kind, date);
}

function resultQueries(db, date) {
  return [
    db.prepare('SELECT sides FROM matches WHERE date = ?').bind(date),
    publicationQuery(db, 'alineacion', date),
  ];
}

function entriesFor(match, alignment) {
  if (match) return JSON.parse(match.sides);
  if (!alignment) return null;
  return JSON.parse(alignment.roster).map(side => side.map((id, slot) => ({
    id, slot, goals: 0, assists: 0, yellow: 0, red: 0, points: 0, late: false, marketValue: null,
  })));
}

function validTeams(teams) {
  return Array.isArray(teams) && teams.length === 2 &&
    teams.every(side => Array.isArray(side) && side.length === 8);
}

function validRoster(roster, ids) {
  if (!validTeams(roster)) return false;
  const selected = roster.flat();
  return new Set(selected).size === 16 && selected.every(id => ids.has(id));
}

function validStats(stats, ids) {
  if (!validTeams(stats)) return false;
  const items = stats.flat();
  if (new Set(items.map(item => item?.id)).size !== 16) return false;
  return items.every(item => item && (
    item.newName === undefined ? ids.has(item.id) :
      Number.isSafeInteger(item.id) && item.id < 0 && typeof item.newName === 'string' &&
      item.newName.trim().length > 0 && item.newName.trim().length <= 60
  ) && ['goals', 'assists', 'yellow', 'red'].every(key => Number.isSafeInteger(item[key]) && item[key] >= 0 && item[key] <= 999) &&
    Number.isFinite(item.points) && Math.abs(item.points) <= 99999 && typeof item.late === 'boolean');
}

function mediaStatements(db, revision, { bytes, type }) {
  const statements = [];
  for (let offset = 0; offset < bytes.byteLength; offset += mediaPartSize) {
    const contents = bytes.subarray(offset, offset + mediaPartSize);
    // Text avoids D1's serialization of binary parameters as arrays of individual numbers.
    statements.push(db.prepare('INSERT INTO media VALUES (?, ?, ?, ?, ?)')
      .bind(revision, offset / mediaPartSize, type, contents.byteLength, contents.toBase64()));
  }
  return statements;
}

async function showMedia(db, kind, revision, method) {
  const referenced = kind === 'carteles'
    ? 'SELECT 1 FROM publications WHERE revision = ?1 UNION ALL SELECT 1 FROM archived_rounds WHERE revision = ?1'
    : 'SELECT 1 FROM players WHERE photo = ?1';
  const columns = method === 'HEAD' ? 'type, size' : 'type, size, contents';
  const { results } = await db.prepare(`
    SELECT ${columns} FROM media WHERE revision = ?1 AND EXISTS (${referenced}) ORDER BY part
  `).bind(revision).all();
  if (!results.length) return new Response(null, { status: 404 });
  const body = method === 'HEAD' ? null : new Blob(results.map(row => Uint8Array.fromBase64(row.contents)));
  return new Response(body, {
    headers: {
      ...securityHeaders,
      'Content-Type': results[0].type,
      'Content-Length': String(results.reduce((sum, row) => sum + row.size, 0)),
      'Cache-Control': 'no-cache',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}

async function editPlayer(db, { id, name, photo }) {
  const cleanName = typeof name === 'string' ? name.trim() : '';
  if (!Number.isSafeInteger(id) || !cleanName || cleanName.length > 60) {
    fail(400, 'Introduce un nombre de hasta 60 caracteres.');
  }
  const before = await db.prepare('SELECT id FROM players WHERE id = ?').bind(id).first();
  if (!before) fail(404, 'No se encontró el jugador.');
  const statements = [];
  const revision = photo == null ? null : randomHex(16);
  if (revision) {
    statements.push(
      ...mediaStatements(db, revision, readImage(photo)),
      db.prepare('DELETE FROM media WHERE revision = (SELECT photo FROM players WHERE id = ?)').bind(id),
    );
  }
  statements.push(db.prepare(`UPDATE players SET name = ?, photo = COALESCE(?, photo) WHERE id = ? RETURNING ${playerColumns}`)
    .bind(cleanName, revision, id));
  const results = await db.batch(statements);
  return json(formatPlayer(results.at(-1).results[0]));
}

function saveMatchStatements(db, date, entries, stats, players) {
  const market = new Map(entries.flat().map(player => [player.id, player.marketValue]));
  const statements = [];
  let nextId = players.at(-1).id + 1;
  const sides = stats.map(side => side.map(({ id, newName, goals, assists, yellow, red, points, late, mvp, award }, slot) => {
    if (newName !== undefined) {
      id = nextId++;
      statements.push(db.prepare('INSERT INTO players (id, name) VALUES (?, ?)').bind(id, newName.trim()));
    }
    return { id, slot, marketValue: market.get(id) ?? null, goals, assists, yellow, red, points, late, ...(mvp ? { mvp } : {}), ...(award ? { award } : {}) };
  }));
  statements.push(db.prepare('INSERT INTO matches VALUES (?, ?) ON CONFLICT(date) DO UPDATE SET sides = excluded.sides')
    .bind(date, JSON.stringify(sides)));
  return statements;
}

async function savePublication(db, payload, correction) {
  const { kind, date, roster, poster, stats, editRevision } = payload;
  if (!validDate(date) || (!correction && !kinds.includes(kind))) fail(400, 'Selecciona un tipo y una fecha válidos.');
  const points = correction || kind === 'puntos';
  const [rosterRows, saved, alignment, previous] = await db.batch([
    db.prepare(playersQuery), ...resultQueries(db, date), publicationQuery(db, points ? 'puntos' : kind, date),
  ]);
  const players = rosterRows.results;
  const ids = new Set(players.map(player => player.id));
  const match = saved.results[0];
  const entries = points ? entriesFor(match, alignment.results[0]) : null;
  if (correction && !match) fail(400, 'Publica primero el resultado del partido.');
  if (points && (!entries || !validStats(stats, ids))) fail(400, 'Comprueba la alineación y las estadísticas de cada jugador.');
  if (points && !validAwards(stats.flat(), !correction || entries.flat().some(player => player.mvp))) fail(400, invalidAwards);
  if (!points && !validRoster(roster, ids)) fail(400, 'Selecciona ocho jugadores distintos por equipo, sin repetir entre equipos.');

  const statements = points ? saveMatchStatements(db, date, entries, stats, players) : [];
  if (correction) {
    await commitPublication(db, statements);
    return json({});
  }
  const existing = previous.results[0];
  if (typeof editRevision === 'string') {
    if (existing?.revision !== editRevision) fail(409, 'La publicación ha cambiado. Vuelve a abrirla.');
    return updatePost(db, editRevision, { roster: points ? null : JSON.stringify(roster), poster }, statements);
  }
  const nextOrder = '(SELECT COALESCE(MAX(publication_order), 0) + 1 FROM publications)';
  if (points && poster == null && existing) {
    statements.push(db.prepare(`UPDATE publications SET publication_order = ${nextOrder}
      WHERE kind = ? AND date = ? RETURNING revision`).bind(kind, date));
  } else {
    const revision = randomHex(16);
    statements.push(
      ...mediaStatements(db, revision, readImage(poster)),
      db.prepare('DELETE FROM media WHERE revision = (SELECT revision FROM publications WHERE kind = ? AND date = ?)').bind(kind, date),
      db.prepare(`
        INSERT INTO publications (kind, date, roster, revision, publication_order)
        VALUES (?, ?, ?, ?, ${nextOrder})
        ON CONFLICT(kind, date) DO UPDATE SET roster = excluded.roster,
          revision = excluded.revision, publication_order = excluded.publication_order
        RETURNING revision
      `).bind(kind, date, points ? null : JSON.stringify(roster), revision),
    );
  }
  const results = await commitPublication(db, statements);
  return json(results.at(-1).results[0], 201);
}

async function saveGenericPublication(db, input) {
  const fields = genericFields(input);
  if (!fields) fail(400, genericFieldsError);
  if (typeof input.editRevision === 'string') {
    const row = await db.prepare("SELECT 1 FROM publications WHERE kind = 'generica' AND revision = ?").bind(input.editRevision).first();
    if (!row) fail(409, 'La publicación ha cambiado. Vuelve a abrirla.');
    return updatePost(db, input.editRevision, { ...fields, poster: input.poster });
  }
  const revision = randomHex(16);
  await commitPublication(db, [
    ...mediaStatements(db, revision, readImage(input.poster)),
    db.prepare(`
      INSERT INTO publications (kind, date, revision, publication_order, title, body)
      VALUES ('generica', ?, ?, (SELECT COALESCE(MAX(publication_order), 0) + 1 FROM publications), ?, ?)
    `).bind(revision, revision, fields.title, fields.text),
  ]);
  return json({ revision }, 201);
}

async function listPosts(db) {
  const { results } = await db.prepare(`SELECT kind, date, revision, title, body AS text
    FROM publications ORDER BY publication_order DESC`).all();
  return results.map(publicationFeedItem);
}

async function updatePost(db, previous, { roster = null, title = null, text = null, poster }, statements = []) {
  const revision = poster == null ? previous : randomHex(16);
  if (poster != null) statements.push(...mediaStatements(db, revision, readImage(poster)));
  // A stale revision must roll back the entire batch, including match and image writes.
  statements.push(db.prepare(`INSERT INTO publications (kind, date, revision, publication_order)
    SELECT 'convocatoria', '', NULL, 0 WHERE NOT EXISTS (SELECT 1 FROM publications WHERE revision = ?)`).bind(previous));
  statements.push(db.prepare(`UPDATE publications SET roster = ?, title = ?, body = ?, revision = ?
    WHERE revision = ?`).bind(roster, title, text, revision, previous));
  if (revision !== previous) statements.push(db.prepare('DELETE FROM media WHERE revision = ?').bind(previous));
  try {
    await commitPublication(db, statements);
  } catch (error) {
    if (String(error).includes('NOT NULL constraint failed: publications.revision')) fail(409, 'La publicación ha cambiado. Vuelve a abrirla.');
    throw error;
  }
  return json({ revision }, 201);
}

async function deletePost(db, input) {
  if (typeof input.revision !== 'string') fail(404, 'No se encontró la publicación.');
  const results = await db.batch([
    db.prepare('DELETE FROM media WHERE revision = ? AND EXISTS (SELECT 1 FROM publications WHERE revision = ?)')
      .bind(input.revision, input.revision),
    db.prepare('DELETE FROM publications WHERE revision = ? RETURNING revision').bind(input.revision),
  ]);
  if (!results[1].results.length) fail(404, 'No se encontró la publicación.');
  return json({});
}

async function commitPublication(db, statements) {
  // D1 rolls back the entire batch if a parallel request takes the same newly allocated player ID.
  try {
    return await db.batch(statements);
  } catch (error) {
    if (String(error).includes('UNIQUE constraint failed: players.id')) {
      fail(409, 'El catálogo cambió. Vuelve a guardar para actualizarlo.');
    }
    throw error;
  }
}

async function editPublication(db, query) {
  const kind = query.get('tipo');
  const date = query.get('fecha');
  if (!kinds.includes(kind) || !validDate(date)) fail(400, 'Tipo o fecha no válidos.');
  if (kind !== 'puntos') {
    const row = await publicationQuery(db, kind, date).first();
    return json(row ? { roster: JSON.parse(row.roster), revision: row.revision } : null);
  }

  const [players, existing, match, alignment] = await db.batch([
    db.prepare(playersQuery), publicationQuery(db, kind, date), ...resultQueries(db, date),
  ]);
  const entries = entriesFor(match.results[0], alignment.results[0]);
  if (!entries) fail(404, 'No hay alineación para esa fecha.');
  const roster = new Map(catalog(players.results).map(player => [player.id, player]));
  return json({ ...formatMatch(date, entries, roster), revision: existing.results[0]?.revision ?? null });
}

async function admin(request, env, url) {
  const { pathname, searchParams, origin } = url;
  const { method } = request;
  if (method === 'POST' && request.headers.get('Origin') !== origin) fail(403, 'Origen no permitido.');
  const action = pathname.slice('/api/admin/'.length);
  if (action === 'login' && method === 'POST') return login(request, env);
  const hash = await requireSession(request, env.DB);
  if (action === 'session' && method === 'GET') return json(await league(env.DB, true));
  if (action === 'publicaciones' && method === 'GET') return json(await listPosts(env.DB));
  if (action === 'publicacion' && method === 'GET') return editPublication(env.DB, searchParams);
  if (action === 'logout' && method === 'POST') {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(hash).run();
    return json({}, 200, { 'Set-Cookie': sessionCookie('', 0) });
  }
  if (method === 'POST' && ['jugador', 'publicacion', 'resultado', 'borrar-publicacion'].includes(action)) {
    const input = await parseBody(request, Math.ceil(maxImageBytes / 3) * 4 + 32768) ?? {};
    if (action === 'borrar-publicacion') return deletePost(env.DB, input);
    if (action === 'jugador') return editPlayer(env.DB, input);
    if (action === 'publicacion' && input.kind === 'generica') return saveGenericPublication(env.DB, input);
    return savePublication(env.DB, input, action === 'resultado');
  }
  fail(404, 'Página no encontrada.');
}

async function asset(request, env, url) {
  if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 });
  const path = url.pathname;
  const loginPage = /^\/(login\/?|admin\.html)$/.test(path);
  const publicPage = /^\/(?:index\.html|partidos(?:\/(?:\d{4}-\d{2}-\d{2}|jornada-[1-9]\d*))?\/?|clasificacion\/?)?$/.test(path);
  if (path.endsWith('.html') && !loginPage && !publicPage) return new Response(null, { status: 404 });
  const target = new URL(loginPage ? '/admin.html' : publicPage ? '/index.html' : path, url);
  const response = await env.ASSETS.fetch(new Request(target, publicPage ? { method: 'GET' } : request));
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(securityHeaders)) headers.set(name, value);
  if (loginPage || publicPage) {
    headers.set('Content-Security-Policy', htmlPolicy);
    headers.set('Cache-Control', 'no-cache');
  }
  if (publicPage && response.ok) {
    headers.delete('Content-Length');
    headers.delete('ETag');
    const body = (await response.text())
      .replace('<span class="preview-label">Datos de prueba</span>', '')
      .replace('para consultar esta maqueta.', 'para consultar la liga.');
    return new Response(request.method === 'HEAD' ? null : body, { status: response.status, headers });
  }
  return new Response(response.body, { status: response.status, headers });
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      const path = url.pathname;
      if (request.method === 'GET' && path === '/api/carteles') {
        const [publications, archive] = await env.DB.batch([
          env.DB.prepare(`SELECT kind, CASE WHEN kind != 'generica' THEN date END AS date,
            revision, title, body AS text FROM publications ORDER BY publication_order DESC`),
          env.DB.prepare("SELECT 'puntos' AS kind, round, date, revision FROM archived_rounds ORDER BY round DESC"),
        ]);
        return json([...publications.results.map(publicationFeedItem), ...archive.results]);
      }
      if (request.method === 'GET' && path === '/api/liga') return json(await league(env.DB, false));
      if (path.startsWith('/api/admin/')) return await admin(request, env, url);
      if (path.startsWith('/api/')) fail(404, 'Página no encontrada.');
      const media = /^\/(carteles|fotos)\/([a-f0-9]{32})$/.exec(path);
      if (media && ['GET', 'HEAD'].includes(request.method)) return await showMedia(env.DB, media[1], media[2], request.method);
      return await asset(request, env, url);
    } catch (error) {
      if (error instanceof RequestError) return json({ error: error.message }, error.status);
      console.error(error);
      return json({ error: 'No se pudo completar la solicitud.' }, 500);
    }
  },
};
