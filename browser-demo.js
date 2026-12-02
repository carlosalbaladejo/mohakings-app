// GitHub Pages demo only. All writes stay in IndexedDB for this browser.
import { history, players } from './demo.js';

const sessionKey = 'mohakings-demo-admin:' + new URL(document.baseURI).pathname;
const kinds = ['convocatoria', 'alineacion', 'puntos'];
const fields = ['goals', 'assists', 'yellow', 'red'];
let database;
const seed = {
  players,
  history: history.map(match => ({
    ...match,
    sides: match.sides.map(side => side.map(({ card, ...player }) => ({
      ...player, yellow: Number(card === 'yellow'), red: Number(card === 'red'),
    }))),
  })),
};
const samples = [
  { kind: 'alineacion', date: '2026-12-01' },
  { kind: 'convocatoria', date: '2026-12-01' },
  { kind: 'puntos', date: history[0].date },
];

const emptyState = () => ({ publications: [], results: {}, players: {} });

function openDatabase() {
  return database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('mohakings-demo:' + new URL(document.baseURI).pathname, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('league');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('No se pudo acceder al almacenamiento de este navegador.'));
  });
}

async function stateOperation(operation, write = false) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('league', write ? 'readwrite' : 'readonly');
    const store = transaction.objectStore('league');
    let result;
    let error;
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(error ?? new Error('No se pudieron guardar los cambios en este navegador.'));
    const request = store.get('state');
    request.onsuccess = () => {
      const state = request.result ?? emptyState();
      try {
        result = operation(state);
        if (write) store.put(state, 'state');
      } catch (failure) {
        error = failure;
        transaction.abort();
      }
    };
  });
}

function catalog(seed, state) {
  return [...seed.players.map(player => state.players[player.id] ?? player),
    ...Object.values(state.players).filter(player => player.id >= seed.players.length)];
}

function matchFor(date, sides, players) {
  const resolved = sides.map(side => side.map(player => ({ ...player, ...players[player.id] })));
  return { date, sides: resolved, score: resolved.map(side => side.reduce((sum, player) => sum + player.goals, 0)) };
}

function leagueFor(seed, state) {
  const players = catalog(seed, state);
  const matches = new Map(seed.history.map(match => [match.date, match.sides]));
  for (const [date, sides] of Object.entries(state.results)) matches.set(date, sides);
  const history = [...matches].sort(([a], [b]) => b.localeCompare(a))
    .map(([date, sides]) => matchFor(date, sides, players));
  const dates = [...new Set([...matches.keys(), ...state.publications
    .filter(item => item.kind === 'alineacion').map(item => item.date)])].sort().reverse();
  return { players, history, dates, statTotals: [] };
}

function existingPublication(state, kind, date) {
  return state.publications.find(item => item.kind === kind && item.date === date);
}

function entriesFor(seed, state, date) {
  const sides = state.results[date] ?? seed.history.find(match => match.date === date)?.sides;
  if (sides) return sides;
  return existingPublication(state, 'alineacion', date)?.roster.map(side => side.map((id, slot) => ({
    id, slot, goals: 0, assists: 0, yellow: 0, red: 0, points: 0, late: false, marketValue: null,
  })));
}

export async function readDemoLeague(allowReadOnly = true) {
  try {
    return await stateOperation(state => leagueFor(seed, state));
  } catch (error) {
    if (!allowReadOnly) throw error;
    return leagueFor(seed, emptyState());
  }
}

export async function readDemoFeed() {
  const local = await stateOperation(state => state.publications).catch(() => []);
  return [
    ...local.map(({ kind, date, image }) => ({ kind, date, source: URL.createObjectURL(image) })),
    ...samples.filter(sample => !local.some(item => item.kind === sample.kind && item.date === sample.date))
      .map(sample => ({ ...sample, source: sample.kind + '.webp' })),
  ];
}

function decodeImage(encoded) {
  if (typeof encoded !== 'string' || encoded.length > Math.ceil(8 * 1024 * 1024 / 3) * 4) return null;
  const data = atob(encoded);
  if (data.length > 8 * 1024 * 1024) return null;
  const type = data.startsWith('\x89PNG\r\n\x1a\n') ? 'image/png'
    : data.startsWith('\xff\xd8\xff') ? 'image/jpeg'
      : data.startsWith('RIFF') && data.slice(8, 12) === 'WEBP' ? 'image/webp' : null;
  return type && new Blob([Uint8Array.from(data, char => char.charCodeAt(0))], { type });
}

function teamShape(sides) {
  return Array.isArray(sides) && sides.length === 2 &&
    sides.every(side => Array.isArray(side) && side.length === 8);
}

function saveResult(state, players, entries, date, stats) {
  const flat = teamShape(stats) ? stats.flat() : [];
  if (!entries || flat.length !== 16 || new Set(flat.map(player => player?.id)).size !== 16 ||
    !flat.every(player => player && (player.newName === undefined ? Boolean(players[player.id])
      : player.id < 0 && typeof player.newName === 'string' && player.newName.trim().length > 0 && player.newName.trim().length <= 60) &&
      fields.every(field => Number.isInteger(player[field]) && player[field] >= 0 && player[field] <= 999) &&
      Number.isFinite(player.points) && Math.abs(player.points) <= 99999 && typeof player.late === 'boolean')) {
    throw new Error('Comprueba la alineación y las estadísticas de cada jugador.');
  }
  const market = new Map(entries.flat().map(player => [player.id, player.marketValue]));
  let nextId = players.length;
  state.results[date] = stats.map(side => side.map(({ id, newName, goals, assists, yellow, red, points, late }, slot) => {
    if (newName !== undefined) {
      id = nextId++;
      state.players[id] = { id, name: newName.trim() };
    }
    return { id, slot, goals, assists, yellow, red, points, late, marketValue: market.get(id) ?? null };
  }));
}

export async function demoRequest(path, body) {
  if (path === 'login') {
    await openDatabase();
    sessionStorage.setItem(sessionKey, 'true');
    return {};
  }
  if (!sessionStorage.getItem(sessionKey)) throw new Error('Entra en modo prueba para continuar.');
  if (path === 'logout') {
    sessionStorage.removeItem(sessionKey);
    return {};
  }
  if (path === 'session') return readDemoLeague(false);
  if (body === undefined) {
    const query = new URLSearchParams(path.split('?')[1]);
    const kind = query.get('tipo');
    const date = query.get('fecha');
    return stateOperation(state => {
      const saved = existingPublication(state, kind, date);
      if (kind !== 'puntos') return saved ?? null;
      const sides = entriesFor(seed, state, date);
      if (!sides) throw new Error('No hay alineación para esa fecha.');
      return { ...matchFor(date, sides, catalog(seed, state)), ...saved };
    });
  }

  if (path === 'jugador') {
    const { id, name, photo } = body;
    const clean = name.trim();
    const image = photo === undefined ? null : decodeImage(photo);
    if (!clean || clean.length > 60) throw new Error('Introduce un nombre de hasta 60 caracteres.');
    if (photo !== undefined && !image) throw new Error('Adjunta una foto JPG, PNG o WebP de hasta 8 MB.');
    return stateOperation(state => {
      const player = catalog(seed, state)[id];
      if (!player) throw new Error('No se encontró el jugador.');
      const updated = { ...player, name: clean };
      if (image) updated.photoUrl = `data:${image.type};base64,${photo}`;
      state.players[id] = updated;
      return updated;
    }, true);
  }

  const { kind, date, roster, poster, stats } = body;
  const correcting = path === 'resultado';
  const points = correcting || kind === 'puntos';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !kinds.includes(kind)) {
    throw new Error('Selecciona un tipo y una fecha válidos.');
  }
  const upload = poster === undefined ? null : decodeImage(poster);
  return stateOperation(state => {
    const players = catalog(seed, state);
    if (!points && (!teamShape(roster) || new Set(roster.flat()).size !== 16 ||
      !roster.flat().every(id => Boolean(players[id])))) {
      throw new Error('Selecciona ocho jugadores distintos por equipo, sin repetir entre equipos.');
    }
    if (correcting && !state.results[date] && !seed.history.some(match => match.date === date)) {
      throw new Error('Publica primero el resultado del partido.');
    }
    const image = upload ?? (poster === undefined && points ? existingPublication(state, kind, date)?.image : null);
    if (!correcting && !image) throw new Error('Adjunta una imagen JPG, PNG o WebP de hasta 8 MB.');
    if (points) saveResult(state, players, entriesFor(seed, state, date), date, stats);
    if (correcting) return {};
    const revision = crypto.randomUUID();
    const publication = { kind, date, roster, image, revision };
    state.publications = [publication, ...state.publications.filter(item => item.kind !== kind || item.date !== date)];
    return publication;
  }, true);
}
