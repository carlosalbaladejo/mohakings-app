import { escapeHtml, history as demoFixtures, positions, teams, totalsAt } from './demo.js';
import { cards, icon, incidents, portrait, renderPitch, shield } from './presentation.js';

const staticPreview = document.documentElement.hasAttribute('data-static-preview');
const browserDemo = staticPreview ? await import('./browser-demo.js') : null;
function pageHref(path) {
  if (path === '/') return './';
  const date = staticPreview && /^\/partidos\/(\d{4}-\d{2}-\d{2})$/.exec(path)?.[1];
  if (date && !demoFixtures.some(match => match.date === date)) return 'partidos/?fecha=' + date;
  return path.slice(1) + (staticPreview ? '/' : '');
}

const dateFormat = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const publicationDate = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long', timeZone: 'UTC' });
const formatDate = (date, format = dateFormat) => format.format(new Date(date + 'T12:00:00Z'));

const pointsFormat = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
const valueFormat = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2, minimumFractionDigits: 0 });
const formatValue = value => value == null ? '—' : valueFormat.format(value);

function teamMetric(players, accumulated) {
  const count = players.length;
  const totalPoints = players.reduce((sum, player) => sum + player.points, 0);
  const accumulatedPoints = players.reduce((sum, player) => sum + accumulated[player.id].points, 0);
  const marketValue = count && players.every(player => player.marketValue != null)
    ? players.reduce((sum, player) => sum + player.marketValue, 0) : null;
  const points = count ? pointsFormat.format(totalPoints / count) : '—';
  const total = count ? pointsFormat.format(accumulatedPoints / count) : '—';
  return `<output class="team-metric" aria-label="Media de puntos" data-points="${points}" data-total="${total}" data-value="${formatValue(marketValue)}">${points}</output>`;
}

function playerCell(player, accumulated) {
  return `<div class="player" aria-label="${escapeHtml(player.name)}, ${positions[player.slot]}">
    <span class="face">${portrait(player)}${incidents(player)}</span>
    <span class="player-name">${escapeHtml(player.name)}</span>
    <span class="player-value" data-points="${player.points}" data-total="${accumulated[player.id].points}" data-value="${formatValue(player.marketValue)}">${player.points}</span>
  </div>`;
}

function summary(match) {
  return `<div class="match-card">
    <time datetime="${match.date}">${formatDate(match.date)}</time>
    <div class="scoreline">
      <div class="team">${shield(0)}<strong>Blanco</strong></div>
      <div class="score">${match.score[0]} <span>–</span> ${match.score[1]}</div>
      <div class="team">${shield(1)}<strong>Negro</strong></div>
    </div>
    <div class="incident-columns">
        ${match.sides.map((side, index) => {
          const scorers = side.filter(player => player.goals).sort((a, b) => b.goals - a.goals);
          const booked = side.filter(player => player.yellow || player.red);
          return `<div class="incident-column" aria-label="Incidencias de ${teams[index]}">
            ${scorers.map(player => `<div>${icon('ball', 14)} <span>${escapeHtml(player.name)}${player.goals > 1 ? ` ×${player.goals}` : ''}</span></div>`).join('')}
            ${booked.map(player => `<div class="booking">${cards(player)} <span>${escapeHtml(player.name)}</span></div>`).join('')}
          </div>`;
        }).join('')}
    </div>
  </div>`;
}

const metrics = { points: 'Puntos', total: 'Puntos Totales', value: 'Valor' };

function matchPage(match) {
  const accumulated = totalsAt(players, history, match.date);
  return `<a class="back" href="${pageHref('/partidos')}">${icon('back', 18)} Partidos</a>
    <h1>Resultado</h1>
    ${summary(match)}
    <div class="section-title"><h2>Alineaciones</h2></div>
    <div id="puntos" class="metrics" role="group" aria-label="Estadísticas de jugadores y equipos">
      ${Object.entries(metrics).map(([key, label]) => `<button type="button" aria-pressed="${key === 'points'}" data-metric="${key}">${label}</button>`).join('')}
    </div><p class="metric-note" aria-live="polite"></p>
    ${renderPitch(match.sides, 'campo', player => playerCell(player, accumulated), side => teamMetric(side, accumulated))}`;
}

async function homePage() {
  let published = [];
  try {
    if (browserDemo) published = await browserDemo.readDemoFeed();
    else {
      const response = await fetch('/api/carteles');
      if (response.ok) published = await response.json();
    }
  } catch {
    // Keep navigation available if the publications cannot be loaded.
  }
  const titles = { convocatoria: 'Convocatoria', alineacion: 'Alineación', puntos: 'Puntos' };
  const posters = published.map(poster => ({ ...poster, title: titles[poster.kind] }));
  return `<div class="home-feed">${posters.map(({ kind, date, title, revision, source }, index) => {
    const heading = `<time datetime="${date}">${formatDate(date, publicationDate)}</time><h2>${title}</h2>`;
    const header = kind === 'puntos'
      ? `<a class="result-link" href="${pageHref(`/partidos/${date}`)}">${heading}</a>`
      : heading;
    const image = `<img src="${source ?? `/carteles/${revision}`}" alt=""${index ? ' loading="lazy"' : ''}>`;
    return `<article class="home-poster"><header>${header}</header>
      <button class="poster-open" type="button" aria-label="Ampliar cartel de ${title.toLowerCase()}: ${formatDate(date, publicationDate)}">${image}</button>
    </article>`;
  }).join('')}</div>`;
}

function listPage() {
  return `<h1>Partidos</h1><div class="match-list">
    ${history.map(match => `<a class="match-row" href="${pageHref(`/partidos/${match.date}`)}">
      <time datetime="${match.date}">${formatDate(match.date, shortDate)}</time>
      <span class="list-team">${shield(0)} Blanco</span>
      <strong class="list-score">${match.score.join(' – ')}</strong>
      <span class="list-team">${shield(1)} Negro</span>
      ${icon('next', 16)}
    </a>`).join('')}
  </div>`;
}

function estimateMarketValue(points, matches) {
  // Rounded linear fit to the 24 published values using unrounded points per match.
  return matches > 0 ? Math.max(0, Math.round(15_610_000 + 1_640_000 * points / matches)) : null;
}

function rankingPage() {
  const showResults = !staticPreview && new URLSearchParams(location.search).get('origen') === 'partidos';
  if (league.standings && !showResults) return seasonStandings(league.standings);
  const ranked = totalsAt(players, history).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'es'));
  return `<h1>${showResults ? 'Partidos registrados' : 'Clasificación'}</h1>
    ${league.standings ? `<a class="back" href="clasificacion">${icon('back', 18)} Clasificación de temporada</a>` : ''}
    <div class="table-wrap" role="region" aria-label="Clasificación de jugadores" tabindex="0">
      <table>
        <thead><tr><th scope="col">Jugador</th><th scope="col">Puntos</th><th scope="col">Partidos</th><th scope="col">Goles</th><th scope="col">Asistencias</th><th scope="col">Valor estimado</th></tr></thead>
        <tbody>${ranked.map(player => `<tr>
          <th scope="row"><span class="table-player">${portrait(player)}${escapeHtml(player.name)}</span></th>
          <td class="table-points">${player.points}</td><td>${player.matches}</td><td>${player.goals}</td><td>${player.assists}</td>
          <td>${formatValue(estimateMarketValue(player.points, player.matches))}</td>
        </tr>`).join('')}</tbody>
      </table>
    </div>
    <p class="standings-note">Valor estimado = 15,61 M€ + 1,64 M€ por punto de media. No es el valor oficial del cartel.</p>`;
}

function metricTone(value, low, high) {
  if (value == null) return 'neutral';
  if (value < low) return 'low';
  return value >= high ? 'high' : 'mid';
}

function seasonStandings(groups) {
  const averageFormat = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `<h1>Clasificación</h1>
    ${staticPreview ? '' : '<p class="standings-note">Datos del cartel 2026/27. <a href="clasificacion?origen=partidos">Ver clasificación de los partidos registrados</a></p>'}
    <div class="table-wrap season-wrap" role="region" aria-label="Clasificación de temporada" tabindex="0">
      <table class="season-standings">
        <thead><tr>
          <th scope="col">Jugador</th><th scope="col" aria-label="Posición">#</th>
          <th scope="col" aria-label="Partidos jugados" title="Partidos jugados">PJ</th>
          <th scope="col" aria-label="Puntos">Pts</th>
          <th scope="col" aria-label="Valor de mercado">Valor</th>
          <th scope="col" aria-label="Media de puntos por partido">Media</th>
        </tr></thead>
        ${groups.map(({ zone, rows }) => `<tbody class="zone-${zone.toLowerCase()}">
          <tr class="standings-zone"><th scope="rowgroup" colspan="6">Zona ${zone}</th></tr>
          ${rows.map(([rank, name, matches, points, recordedValue, average]) => {
            const value = recordedValue ?? estimateMarketValue(points, matches);
            return `<tr>
              <th scope="row">${escapeHtml(name)}</th><td>${rank}</td><td>${matches}</td><td>${points}</td>
              <td class="stat-${metricTone(value, 28_000_000, 34_000_000)}">${recordedValue == null && value != null ? '<abbr title="Valor estimado">≈</abbr>' : ''}${formatValue(value)}</td>
              <td class="stat-${metricTone(average, 9, 11)}">${average == null ? '—' : averageFormat.format(average)}</td>
            </tr>`;
          }).join('')}
        </tbody>`).join('')}
      </table>
    </div>`;
}

const basePath = new URL(document.baseURI).pathname;
const pathname = `/${location.pathname.slice(basePath.length)}`.replace(/\/(?:index\.html)?$/, '') || '/';
const localDate = staticPreview && pathname === '/partidos' && new URLSearchParams(location.search).get('fecha');
const route = localDate && /^\d{4}-\d{2}-\d{2}$/.test(localDate) ? `/partidos/${localDate}` : pathname;
const needsLeague = route === '/clasificacion' || route === '/partidos' || route.startsWith('/partidos/');
const league = needsLeague
  ? await (browserDemo ? browserDemo.readDemoLeague() : fetch('/api/liga').then(response => response.ok ? response.json() : null)).catch(() => null)
  : null;
const { players, history } = league ?? { players: [], history: [] };
const match = history.find(match => route === `/partidos/${match.date}`);
const tabs = [
  ['/', 'home', 'Inicio'],
  ['/partidos', 'matches', 'Partidos'],
  ['/clasificacion', 'ranking', 'Clasificación'],
];
const active = match ? '/partidos' : route;
document.querySelector('#tabs').innerHTML = tabs.map(([href, glyph, label]) =>
  `<a href="${pageHref(href)}" ${href === active ? 'aria-current="page"' : ''}>${icon(glyph)}<span>${label}</span></a>`,
).join('');

const main = document.querySelector('#contenido');
const routes = { '/': homePage, '/partidos': listPage, '/clasificacion': rankingPage };
main.innerHTML = needsLeague && !league ? '<h1>No se pudieron cargar los datos</h1>' : match ? matchPage(match) : (Object.hasOwn(routes, route) ? await routes[route]() : '<h1>Página no encontrada</h1><a class="back" href="./">Volver al inicio</a>');
const pageTitle = main.querySelector('h1')?.textContent;
if (pageTitle) document.title = `${pageTitle} · MohaKings League`;

const buttons = [...main.querySelectorAll('[data-metric]')];
const values = main.querySelectorAll('.player-value, .team-metric');
const teamLabels = { points: 'Media de puntos', total: 'Media de puntos totales', value: 'Valor total del equipo' };
const metricNote = main.querySelector('.metric-note');
for (const button of buttons) {
  button.addEventListener('click', () => {
    const key = button.dataset.metric;
    for (const other of buttons) other.setAttribute('aria-pressed', other === button);
    for (const value of values) {
      value.textContent = value.dataset[key];
      if (value.matches('.team-metric')) value.setAttribute('aria-label', teamLabels[key]);
    }
    metricNote.textContent = key !== 'value' ? '' : match.sides.flat().some(player => player.marketValue != null)
      ? 'Valores de mercado de prueba.' : 'Valor de mercado no disponible.';
  });
}

const viewer = document.querySelector('#poster-viewer');
main.querySelector('.home-feed')?.addEventListener('click', event => {
  const button = event.target.closest('.poster-open');
  if (!button) return;
  const image = viewer.querySelector('img');
  image.src = button.querySelector('img').src;
  image.alt = button.getAttribute('aria-label').replace('Ampliar cartel', 'Cartel');
  viewer.showModal();
});
viewer.addEventListener('click', event => {
  if (event.target === viewer) viewer.close();
});
viewer.addEventListener('close', () => viewer.querySelector('img').removeAttribute('src'));

const fragment = document.getElementById(location.hash.slice(1));
if (fragment) fragment.scrollIntoView();

const portraitSheet = new Image();
portraitSheet.addEventListener('load', () => document.documentElement.classList.add('avatar-sheet'));
portraitSheet.src = 'portraits.webp';
