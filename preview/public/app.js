import { archivedLineup, escapeHtml, history as demoFixtures, pointsByPosition, positions, seasonStats, teams, totalsAt } from './demo.js';
import { awardGlyph, cards, icon, incidents, portrait, renderPitch, shield } from './presentation.js?v=fumao-20261202';
import { awards, mvpAward } from './awards.js?v=fumao-20261202';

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
const roundLabel = round => `Jornada ${round}`;
const roundHref = round => pageHref(`/partidos/jornada-${round}`);

const pointsFormat = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
const valueFormat = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2, minimumFractionDigits: 0 });
const formatValue = value => value == null ? '—' : valueFormat.format(value);

function teamMetric(players, accumulated) {
  const count = players.length;
  const totalPoints = players.reduce((sum, player) => sum + player.points, 0);
  const accumulatedPoints = players.reduce((sum, player) => sum + accumulated.get(player.id).points, 0);
  const marketValue = count && players.every(player => player.marketValue != null)
    ? players.reduce((sum, player) => sum + player.marketValue, 0) : null;
  const points = count ? pointsFormat.format(totalPoints / count) : '—';
  const total = count ? pointsFormat.format(accumulatedPoints / count) : '—';
  return `<output class="team-metric" aria-label="Media de puntos" data-points="${points}" data-total="${total}" data-value="${formatValue(marketValue)}">${points}</output>`;
}

function playerCell(player, accumulated) {
  const points = pointsFormat.format(player.points);
  const total = pointsFormat.format(accumulated.get(player.id).points);
  return `<div class="player" aria-label="${escapeHtml(player.name)}, ${positions[player.slot]}">
    <span class="face">${portrait(player)}${incidents(player, true)}</span>
    <span class="player-name">${escapeHtml(player.name)}</span>
    <span class="player-value" data-points="${points}" data-total="${total}" data-value="${formatValue(player.marketValue)}">${points}</span>
  </div>`;
}

function scoreline(score) {
  return `<div class="scoreline">
      <div class="team">${shield(0)}<strong>Blanco</strong></div>
      <div class="score">${score[0]} <span>–</span> ${score[1]}</div>
      <div class="team">${shield(1)}<strong>Negro</strong></div>
    </div>`;
}

function matchIncidents(sides) {
  return `<div class="incident-columns">${sides.map((side, index) => {
    const scorers = side.filter(player => player.goals).sort((a, b) => b.goals - a.goals);
    const booked = side.filter(player => player.yellow || player.red);
    return `<div class="incident-column" aria-label="Incidencias de ${teams[index]}">
      ${scorers.map(player => `<div>${icon('ball', 14)} <span>${escapeHtml(player.name)}${player.goals > 1 ? ` ×${player.goals}` : ''}</span></div>`).join('')}
      ${booked.map(player => `<div class="booking">${cards(player)} <span>${escapeHtml(player.name)}</span></div>`).join('')}
    </div>`;
  }).join('')}</div>`;
}

function summary({ date, score, sides }, archived) {
  const dateLabel = date ? `<time datetime="${date}">${formatDate(date, archived ? publicationDate : dateFormat)}</time>` : '';
  return `<div class="match-card">
    ${dateLabel}
    ${score ? scoreline(score) : ''}
    ${archived ? '<p class="incident-note">Sin desglose de goleadores, asistencias ni tarjetas para esta jornada.</p>' : matchIncidents(sides)}
  </div>`;
}

const metrics = { points: 'Puntos', total: 'Puntos Totales', value: 'Valor' };
const metricNotes = {
  points: 'Equipos: media de puntos del partido.',
  total: 'Equipos: media de puntos acumulados hasta este partido.',
  value: 'Equipos: valor total. Se estima si no hay un importe registrado.',
};

function lineups(squads, accumulated) {
  const sides = league.live ? squads.map(side => side.map(player => {
    const total = accumulated.get(player.id);
    return { ...player, marketValue: recordedMarketValue(total) ?? estimateMarketValue(total.points, total.matches) };
  })) : squads;
  return `<div class="section-title"><h2>Alineaciones</h2></div>
    <div id="puntos" class="metrics" role="group" aria-label="Estadísticas de jugadores y equipos">
      ${Object.entries(metrics).map(([key, label]) => `<button type="button" aria-pressed="${key === 'points'}" data-metric="${key}">${label}</button>`).join('')}
    </div><p class="metric-note" aria-live="polite">${metricNotes.points}</p>
    ${renderPitch(sides, 'campo', player => playerCell(player, accumulated), side => teamMetric(side, accumulated))}`;
}

function matchPage(match, { accumulated, round, revision, archived = false } = {}) {
  const { sides, score } = match;
  const title = round ? (score ? roundLabel(round) : `Puntos · ${roundLabel(round)}`) : 'Resultado';
  return `<a class="back" href="${pageHref('/partidos')}">${icon('back', 18)} Partidos</a>
    <h1>${title}</h1>
    ${summary(match, archived)}
    ${sides.length ? lineups(sides, accumulated ?? totalsAt(players, scoredMatches, match.date)) : '<p>Aún no hay alineaciones ni puntos individuales publicados.</p>'}
    ${revision ? `<a class="back" href="/carteles/${revision}">Ver cartel original</a>` : ''}`;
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
  return `<div class="home-feed">${published.map(({ kind, date, title, text, revision, source, round }, index) => {
    const image = `<img src="${source ?? `/carteles/${revision}`}" alt=""${index ? ' loading="lazy"' : ''}>`;
    if (kind === 'generica') {
      return `<article class="home-poster"><header><h2>${escapeHtml(title)}</h2>
        <p class="home-post-text">${escapeHtml(text)}</p></header>
        <button class="poster-open" type="button" aria-label="Ampliar imagen de ${escapeHtml(title)}">${image}</button>
      </article>`;
    }
    const dateLine = date ? `<time datetime="${date}">${formatDate(date, publicationDate)}</time>` : '';
    const postTitle = round ? `${titles[kind]} · ${roundLabel(round)}` : titles[kind];
    const heading = `${dateLine}<h2>${postTitle}</h2>`;
    const header = kind === 'puntos'
      ? `<a class="result-link" href="${round ? roundHref(round) : pageHref(`/partidos/${date}`)}">${heading}</a>`
      : heading;
    return `<article class="home-poster"><header>${header}</header>
      <button class="poster-open" type="button" aria-label="Ampliar cartel de ${postTitle.toLowerCase()}${date ? ': ' + formatDate(date, publicationDate) : ''}">${image}</button>
    </article>`;
  }).join('')}</div>`;
}

function scoreRow(href, label, score) {
  return `<a class="match-row" href="${href}">
      ${label}
      <span class="list-team">${shield(0)} Blanco</span>
      <strong class="list-score">${score.join(' – ')}</strong>
      <span class="list-team">${shield(1)} Negro</span>
      ${icon('next', 16)}
    </a>`;
}

function listPage() {
  const dateLabel = date => `<time datetime="${date}">${formatDate(date, shortDate)}</time>`;
  return `<h1>Partidos</h1><div class="match-list">
    ${history.map(({ date, score }) => scoreRow(pageHref(`/partidos/${date}`), dateLabel(date), score)).join('')}
    ${archivedRounds.map(({ round, date, score }) => score
      ? scoreRow(roundHref(round), `<span class="round-label"><strong>${roundLabel(round)}</strong>${date ? dateLabel(date) : ''}</span>`, score)
      : `<a class="archive-row" href="${roundHref(round)}">
      <strong>${roundLabel(round)}</strong>
      <span>${date ? formatDate(date, shortDate) : 'Puntos'}</span>
      ${icon('next', 16)}
    </a>`).join('')}
  </div>`;
}

function archivedRoundPage(entry) {
  const { round, date, revision, sides } = entry;
  const detailed = date && historyByDate.get(date);
  const profiles = new Map(players.map(player => [player.id, player]));
  const squads = detailed?.sides ?? archivedLineup(sides).map(side =>
    side.map(player => ({ ...profiles.get(player.id), ...player })));
  // Some sheets have no date; their round numbers still give the sequence.
  const earlierRounds = archivedRounds.filter(entry => entry.round <= round)
    .map(entry => historyByDate.get(entry.date) ?? entry);
  return matchPage({ ...entry, ...detailed, sides: squads }, {
    round, revision, accumulated: totalsAt(players, earlierRounds), archived: !detailed,
  });
}

function estimateMarketValue(points, matches) {
  // Rounded linear fit to the 24 published values using unrounded points per match.
  return matches > 0 ? Math.max(0, Math.round(15_610_000 + 1_640_000 * points / matches)) : null;
}

function recordedMarketValue(player) {
  return player.opening?.value ?? null;
}

function sortableHeader(label, type = 'number', title = label, direction = '') {
  return `<th scope="col"${direction ? ` aria-sort="${direction}"` : ''}>
    <button class="sort-button" type="button" data-sort="${type}" aria-label="${title}" title="${title}">${label}</button>
  </th>`;
}

function pointsRanking(showResults) {
  if (league.standings && !showResults) return seasonStandings(league.standings);
  const ranked = [...totalsAt(players, scoredMatches).values()]
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'es'));
  if (league.live) {
    const groups = ['Oro', 'Plata', 'Bronce'].map(zone => ({ zone, rows: [] }));
    let rank = 0;
    ranked.filter(player => player.matches > 0).forEach((player, index, list) => {
      const { name, matches, points } = player;
      if (points !== list[index - 1]?.points) rank = index + 1;
      const zone = rank <= 8 ? 0 : rank <= 17 ? 1 : 2;
      const average = points / matches;
      groups[zone].rows.push([rank, name, matches, points, recordedMarketValue(player), average, player]);
    });
    const populated = groups.filter(group => group.rows.length);
    return populated.length ? seasonStandings(populated, true) : '<p>Aún no se han publicado resultados.</p>';
  }
  return `${league.standings ? `<a class="back" href="clasificacion">${icon('back', 18)} Clasificación de temporada</a>` : ''}
    <div class="table-wrap" role="region" aria-label="Clasificación de jugadores" tabindex="0">
      <table class="sortable-standings">
        <thead><tr>
          ${sortableHeader('Jugador', 'text')}
          <th scope="col" aria-sort="descending"><button class="sort-button" type="button" data-sort="number">Puntos</button></th>
          ${['Partidos', 'Goles', 'Asistencias', 'Valor estimado'].map(label => sortableHeader(label)).join('')}
        </tr></thead>
        <tbody>${ranked.map(player => `<tr>
          <th scope="row" data-sort-value="${escapeHtml(player.name)}"><span class="table-player">${portrait(player)}${escapeHtml(player.name)}</span></th>
          <td class="table-points">${player.points}</td><td>${player.matches}</td><td>${player.goals}</td><td>${player.assists}</td>
          <td data-sort-value="${estimateMarketValue(player.points, player.matches) ?? ''}">${formatValue(estimateMarketValue(player.points, player.matches))}</td>
        </tr>`).join('')}</tbody>
      </table>
    </div>
    <p class="standings-note">Valor estimado = 15,61 M€ + 1,64 M€ por punto de media. No es el valor oficial del cartel.</p>`;
}

function statRanking(rows, label, position = false) {
  if (!rows.length) return '<p>Aún no hay datos para esta clasificación.</p>';
  rows.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'es'));
  let rank = 0;
  return `<div class="table-wrap stat-wrap" role="region" aria-label="${label}" tabindex="0">
    <table class="sortable-standings">
      <thead><tr>
        ${sortableHeader('#', 'rank', 'Posición')}${sortableHeader('Jugador', 'text')}
        ${position ? sortableHeader('PJ', 'number', 'Partidos en esta posición') : ''}
        ${sortableHeader(position ? 'Puntos' : label, 'number', label, 'descending')}
      </tr></thead>
      <tbody>${rows.map((player, index) => {
        if (player.value !== rows[index - 1]?.value) rank = index + 1;
        return `<tr>
          <td>${rank}</td>
          <th scope="row" data-sort-value="${escapeHtml(player.name)}"><span class="table-player">${portrait(player)}<span>${escapeHtml(player.name)}</span></span></th>
          ${position ? `<td>${player.matches}</td>` : ''}
          <td class="table-points" data-sort-value="${player.value}">${pointsFormat.format(player.value)}</td>
        </tr>`;
      }).join('')}</tbody>
    </table>
  </div>`;
}

function rankingPage() {
  const showResults = !staticPreview && new URLSearchParams(location.search).get('origen') === 'partidos';
  const heading = `<h1>${showResults && !league.live ? 'Partidos registrados' : 'Clasificación'}</h1>`;
  const points = pointsRanking(showResults);
  if (!league.statTotals) return heading + points;

  const stats = seasonStats(players, league.statTotals, history, archivedRounds, league.statsSince);
  const statsNote = '<p class="standings-note">Solo se muestran jugadores con dato registrado.</p>';
  const roleNote = '<p class="standings-note">Solo cuentan los partidos jugados en esta posición.</p>';
  const views = [
    ['puntos', 'Puntos', points],
    ...[['goles', 'Goles', 'goals'], ['asistencias', 'Asistencias', 'assists']].map(([key, label, stat]) => {
      const rows = stats.filter(player => player[stat] != null).map(player => ({
        ...player, value: player[stat],
      }));
      return [key, label, statsNote + statRanking(rows, label)];
    }),
    ...[
      ['delantero', 'Delantero', 'Delantero'],
      ['defensa', 'Defensa', 'Defensa'],
      ['centrocampista', 'Centrocampista', 'Medio'],
      ['portero', 'Portero', 'Portería'],
    ].map(([key, label, position]) => {
      const rows = pointsByPosition(players, scoredMatches, position)
        .map(player => ({ ...player, value: player.points }));
      return [key, label, statRanking(rows, `Puntos como ${label.toLowerCase()}`, true) + roleNote];
    }),
  ];

  return `${heading}<div class="ranking-tabs" role="tablist" aria-label="Tipo de clasificación">
    ${views.map(([key, label], index) => `<button type="button" role="tab" id="tab-${key}"
      aria-controls="ranking-${key}" aria-selected="${index === 0}" tabindex="${index === 0 ? 0 : -1}">${label}</button>`).join('')}
  </div>${views.map(([key, , content], index) => `<section role="tabpanel" id="ranking-${key}"
    aria-labelledby="tab-${key}"${index ? ' hidden' : ''}>${content}</section>`).join('')}`;
}

function metricTone(value, low, high) {
  if (value == null) return 'neutral';
  if (value < low) return 'low';
  return value >= high ? 'high' : 'mid';
}

function seasonStandings(groups, live = false) {
  const averageFormat = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `${live || staticPreview ? '' : '<p class="standings-note">Datos del cartel 2026/27. <a href="clasificacion?origen=partidos">Ver clasificación de los partidos registrados</a></p>'}
    <div class="table-wrap season-wrap" role="region" aria-label="Clasificación de temporada" tabindex="0">
      <table class="season-standings sortable-standings">
        <thead><tr>
          ${sortableHeader('Jugador', 'text')}${sortableHeader('#', 'rank', 'Posición', 'ascending')}
          ${sortableHeader('PJ', 'number', 'Partidos jugados')}
          ${sortableHeader('Pts', 'number', 'Puntos')}
          ${sortableHeader('Valor', 'number', 'Valor de mercado')}
          ${sortableHeader('Media', 'number', 'Media de puntos por partido')}
        </tr></thead>
        ${groups.map(({ zone, rows }) => `<tbody>
          <tr class="standings-zone zone-${zone.toLowerCase()}"><th scope="rowgroup" colspan="6">Zona ${zone}</th></tr>
          ${rows.map(([rank, name, matches, points, recordedValue, average, player]) => {
            const value = recordedValue ?? estimateMarketValue(points, matches);
            return `<tr class="zone-${zone.toLowerCase()}">
              <th scope="row" data-sort-value="${escapeHtml(name)}">${player ? `<span class="season-player">${portrait(player)}<span>${escapeHtml(name)}</span></span>` : escapeHtml(name)}</th>
              <td>${rank}</td><td>${matches}</td><td data-sort-value="${points}">${pointsFormat.format(points)}</td>
              <td class="stat-${metricTone(value, 28_000_000, 34_000_000)}" data-sort-value="${value ?? ''}">${recordedValue == null && value != null ? '<abbr title="Valor estimado">≈</abbr>' : ''}${formatValue(value)}</td>
              <td class="stat-${metricTone(average, 9, 11)}" data-sort-value="${average ?? ''}">${average == null ? '—' : averageFormat.format(average)}</td>
            </tr>`;
          }).join('')}
        </tbody>`).join('')}
      </table>
    </div>
    ${live && groups.some(group => group.rows.some(row => row[4] == null)) ? '<p class="standings-note">≈ Valor estimado a partir de los puntos por partido.</p>' : ''}`;
}

function enableStandingsSort(table) {
  const bodies = [...table.tBodies];
  const groups = bodies.map(body => [...body.rows].filter(row => !row.classList.contains('standings-zone')));
  const rows = groups.flat();
  const orderedBody = table.createTBody();
  orderedBody.hidden = true;
  const names = new Intl.Collator('es', { sensitivity: 'base' });

  table.tHead.addEventListener('click', event => {
    const button = event.target.closest('.sort-button');
    if (!button) return;
    const header = button.closest('th');
    const type = button.dataset.sort;
    const current = header.getAttribute('aria-sort');
    const direction = current === 'ascending' || (!current && type === 'number') ? 'descending' : 'ascending';
    table.tHead.querySelector('[aria-sort]')?.removeAttribute('aria-sort');
    header.setAttribute('aria-sort', direction);

    const original = type === 'rank' && direction === 'ascending';
    for (const body of bodies) body.hidden = !original;
    orderedBody.hidden = original;
    if (original) {
      bodies.forEach((body, index) => body.append(...groups[index]));
      return;
    }

    const valueOf = row => {
      const cell = row.cells[header.cellIndex];
      return cell.dataset.sortValue ?? cell.textContent.trim();
    };
    const sorted = rows.toSorted((a, b) => {
      const left = valueOf(a), right = valueOf(b);
      if (!left || !right) return Number(!left) - Number(!right);
      const comparison = type === 'text' ? names.compare(left, right) : Number(left) - Number(right);
      return direction === 'ascending' ? comparison : -comparison;
    });
    orderedBody.append(...sorted);
  });
}

const basePath = new URL(document.baseURI).pathname;
const pathname = `/${location.pathname.slice(basePath.length)}`.replace(/\/(?:index\.html)?$/, '') || '/';
const localDate = staticPreview && pathname === '/partidos' && new URLSearchParams(location.search).get('fecha');
const route = localDate && /^\d{4}-\d{2}-\d{2}$/.test(localDate) ? `/partidos/${localDate}` : pathname;
const needsLeague = route === '/clasificacion' || route === '/partidos' || route.startsWith('/partidos/');
const league = needsLeague
  ? await (browserDemo ? browserDemo.readDemoLeague() : fetch('/api/liga').then(response => response.ok ? response.json() : null)).catch(() => null)
  : null;
const { players = [], history = [], archivedRounds = [] } = league ?? {};
// If a detailed result exists for a known date, use it instead of the archived sheet.
const historyByDate = new Map(history.map(match => [match.date, match]));
const scoredMatches = [...history, ...archivedRounds.filter(round => round.sides.length && !historyByDate.has(round.date))];
const match = history.find(match => route === `/partidos/${match.date}`);
const archivedRound = archivedRounds.find(({ round, date }) =>
  route === `/partidos/jornada-${round}` || (date && route === `/partidos/${date}`));
const previewMatch = league?.previewMatches?.find(({ date }) => route === `/partidos/${date}`);
const tabs = [
  ['/', 'home', 'Inicio'],
  ['/partidos', 'matches', 'Partidos'],
  ['/clasificacion', 'ranking', 'Clasificación'],
];
const active = match || archivedRound || previewMatch ? '/partidos' : route;
document.querySelector('#tabs').innerHTML = tabs.map(([href, glyph, label]) =>
  `<a href="${pageHref(href)}" ${href === active ? 'aria-current="page"' : ''}>${icon(glyph)}<span>${label}</span></a>`,
).join('');

const main = document.querySelector('#contenido');
const routes = { '/': homePage, '/partidos': listPage, '/clasificacion': rankingPage };
if (needsLeague && !league) main.innerHTML = '<h1>No se pudieron cargar los datos</h1>';
else if (match) main.innerHTML = matchPage(match);
else if (archivedRound) main.innerHTML = archivedRoundPage(archivedRound);
else if (previewMatch) main.innerHTML = matchPage(previewMatch, { accumulated: totalsAt(players, [previewMatch]) });
else main.innerHTML = Object.hasOwn(routes, route) ? await routes[route]() : '<h1>Página no encontrada</h1><a class="back" href="./">Volver al inicio</a>';
main.querySelectorAll('.sortable-standings').forEach(enableStandingsSort);
const rankingTabs = [...main.querySelectorAll('.ranking-tabs [role="tab"]')];
function selectRanking(index) {
  rankingTabs.forEach((tab, position) => {
    const selected = position === index;
    tab.setAttribute('aria-selected', selected);
    tab.tabIndex = selected ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
  });
  const selected = rankingTabs[index];
  selected.focus({ preventScroll: true });
  selected.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
rankingTabs.forEach((tab, index) => {
  tab.addEventListener('click', () => selectRanking(index));
  tab.addEventListener('keydown', event => {
    const last = rankingTabs.length - 1;
    let next;
    switch (event.key) {
      case 'ArrowLeft': next = index === 0 ? last : index - 1; break;
      case 'ArrowRight': next = index === last ? 0 : index + 1; break;
      case 'Home': next = 0; break;
      case 'End': next = last; break;
      default: return;
    }
    event.preventDefault();
    selectRanking(next);
  });
});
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
    metricNote.textContent = key !== 'value' || league.live ? metricNotes[key] : match.sides.flat().some(player => player.marketValue != null)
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

const awardDialog = document.querySelector('#award-viewer');
const awardObject = awardDialog.querySelector('.award-object');
const awardTitle = awardDialog.querySelector('#award-title');
const godLikeFrames = ['god-like-charge.webp', 'god-like-powered.webp'];
const awardProps = {
  'the-wall': `<span class="award-wall">${'<i></i>'.repeat(7)}</span>`,
  fumao: `<span class="award-cannabis-leaf">${'<i></i>'.repeat(7)}</span>${awardGlyph('fumao', '')}`,
  'god-like': `<span class="award-powerup">
    <img class="award-charge" src="${godLikeFrames[0]}" alt="">
    <img class="award-powered" src="${godLikeFrames[1]}" alt="">
    <span class="award-shreds"><i></i><i></i><i></i><i></i></span>
  </span>`,
};
if (main.querySelector('.award-trigger[data-award="god-like"]')) {
  for (const src of godLikeFrames) {
    const preload = document.createElement('link');
    preload.rel = 'preload';
    preload.as = 'image';
    preload.href = src;
    document.head.append(preload);
  }
}
main.querySelector('.pitch')?.addEventListener('click', event => {
  const button = event.target.closest('.award-trigger');
  if (!button) return;

  const { award } = button.dataset;
  const [label, symbol] = award === 'mvp' ? mvpAward : awards[award];
  const name = button.closest('.player').querySelector('.player-name').textContent;
  const title = { mvp: 'el MVP', fumao: 'un fumao' }[award] ?? label;
  awardTitle.textContent = `${name} es ${title}`;
  awardDialog.dataset.award = award;
  awardObject.innerHTML = awardProps[award] ?? awardGlyph(award, symbol);
  awardDialog.showModal();
});
awardDialog.addEventListener('click', event => {
  if (event.target === awardDialog) awardDialog.close();
});

const fragment = document.getElementById(location.hash.slice(1));
if (fragment) fragment.scrollIntoView();

const portraitSheet = new Image();
portraitSheet.addEventListener('load', () => document.documentElement.classList.add('avatar-sheet'));
portraitSheet.src = 'portraits.webp';
