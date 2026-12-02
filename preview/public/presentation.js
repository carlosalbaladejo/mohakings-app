import { awards, mvpAward } from './awards.js?v=fumao-20261202';
import { escapeHtml, teams } from './demo.js';

const paths = {
  home: '<path d="m3 10 9-7 9 7v10H3zm6 10v-6h6v6"/>',
  matches: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M12 4v16M3 9h3v6H3m18-6h-3v6h3"/><circle cx="12" cy="12" r="2.5"/>',
  ranking: '<path d="M3 20h18M5 20v-7h4v7m2 0V4h4v16m2 0v-9h3v9"/>',
  back: '<path d="m14.5 5-7 7 7 7m-7-7H21"/>',
  next: '<path d="m9 6 6 6-6 6"/>',
  ball: '<circle cx="12" cy="12" r="9"/><path d="m10 9 4 0 2 4-4 3-4-3 2-4Zm0 0L8 4m6 5 2-5m0 9 5 1m-9 2v5m-4-8-5 1"/>',
  hourglass: '<path d="M6 3h12M6 21h12M8 3v4c0 3 4 5 4 5s4-2 4-5V3m-8 18v-4c0-3 4-5 4-5s4 2 4 5v4"/>',
  boot: '<path d="M3 17v-6l4 1 4-6 4 4-1 3 6 1 1 2v2H3zm3 1v2m6-2v2m6-2v2m-5-9-3-1m1 4-3-1"/>',
};

export function icon(name, size = 22) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
}

export function shield(side) {
  return `<img class="shield" src="escudo-${side ? 'negro' : 'blanco'}.png" alt="">`;
}

export function portrait(player) {
  if (player.photoUrl) return `<img class="avatar player-photo" src="${escapeHtml(player.photoUrl)}" alt="">`;
  if (player.photo) return `<img class="avatar player-photo" src="/fotos/${player.photo}" alt="">`;
  const initials = escapeHtml(player.name.slice(0, 2));
  if (player.useInitials || player.id < 0 || player.id >= 16) return `<span class="avatar" aria-hidden="true">${initials}</span>`;
  return `<span class="avatar avatar-demo" aria-hidden="true" style="--column:${player.id % 4};--row:${Math.floor(player.id / 4)}"><span>${initials}</span></span>`;
}

export function cards(player) {
  return [[player.yellow, 'yellow', 'amarilla'], [player.red, 'red', 'roja']]
    .filter(([count]) => count > 0)
    .map(([count, type, label]) => `<span class="card-badge" role="img" aria-label="Tarjeta ${label}${count > 1 ? ' ×' + count : ''}">
      <i class="card-icon ${type}"></i>${count > 1 ? `<b>${count}</b>` : ''}
    </span>`).join('');
}

export function awardGlyph(key, symbol) {
  if (key === 'fat-ass') return '<span class="award-backside" aria-hidden="true"><i></i><i></i></span>';
  return `<span class="award-glyph award-glyph--${key}" aria-hidden="true">${symbol}</span>`;
}

export function incidents(player, interactiveAwards = false) {
  const stats = [[player.goals, 'ball', 'gol', 'goles'], [player.assists, 'boot', 'asistencia', 'asistencias']];
  const badges = [];
  if (player.mvp) badges.push(['mvp', mvpAward]);
  if (Object.hasOwn(awards, player.award)) badges.push([player.award, awards[player.award]]);
  return `
    ${badges.length ? `<span class="player-awards">${badges.map(([key, [label, symbol]]) => {
      const badge = `<span class="award-medallion">${awardGlyph(key, symbol)}</span>`;
      return interactiveAwards
        ? `<button class="award-trigger" type="button" data-award="${key}" aria-haspopup="dialog"
             aria-label="${label}: ${escapeHtml(player.name)}" title="${label}">${badge}</button>`
        : `<span role="img" aria-label="${label}" title="${label}">${badge}</span>`;
    }).join('')}</span>` : ''}
    ${player.late ? `<span class="late-penalty" role="img" aria-label="Sanción por llegar tarde" title="Sanción por llegar tarde">${icon('hourglass', 13)}</span>` : ''}
    ${player.yellow || player.red ? `<span class="player-card">${cards(player)}</span>` : ''}
    <span class="player-events">${stats.filter(([count]) => count).map(([count, glyph, singular, plural]) =>
      `<span role="img" aria-label="${count} ${count === 1 ? singular : plural}">${icon(glyph, 13)}${count > 1 ? `<b>${count}</b>` : ''}</span>`,
    ).join('')}</span>`;
}

export function renderPitch(sides, id, renderPlayer, renderMetric = () => '') {
  return `<div class="pitch" id="${id}">
    <div class="field-lines" aria-hidden="true"><i></i><i></i><i></i></div>
    ${sides.map((players, side) => {
      const rows = [players.slice(0, 1), players.slice(1, 4), players.slice(4, 7), players.slice(7)];
      if (side) rows.reverse();
      return `<section class="half ${side ? 'lower' : 'upper'}" aria-label="Alineación de ${teams[side]}">
        <header class="half-label">${shield(side)}<strong>${teams[side]}</strong>${renderMetric(players)}</header>
        <div class="formation">${rows.map(row =>
          `<div class="lineup-row">${row.map(player => renderPlayer(player, side)).join('')}</div>`,
        ).join('')}</div>
      </section>`;
    }).join('')}
  </div>`;
}
