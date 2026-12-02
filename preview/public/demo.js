const names = [
  'Mateo', 'Álex', 'Dani', 'Hugo', 'Iván', 'Nico', 'Sergio', 'Leo',
  'Álvaro', 'Mario', 'Joel', 'Pablo', 'Óscar', 'Lucas', 'Adri', 'Bruno',
];

export const players = names.map((name, id) => ({ id, name }));
export const positions = ['Portería', 'Defensa', 'Defensa', 'Defensa', 'Medio', 'Medio', 'Medio', 'Delantero'];
export const teams = ['Blanco', 'Negro'];

// Read each line of a points poster from its own goal toward midfield.
const archivePitchOrder = [
  [0, 2, 5, 7, 1, 4, 6, 3], // Blanco, goal on the right
  [0, 1, 3, 6, 2, 4, 7, 5], // Negro, goal on the left
];

export function archivedLineup(sides) {
  return sides.map((side, index) => archivePitchOrder[index].map((position, slot) => ({
    ...side[position], slot,
  })));
}

export function seasonStats(players, baseline, history, archivedRounds, since) {
  const profiles = new Map(players.map(player => [player.id, player]));
  const totals = new Map();
  for (const { id, name, goals, assists } of baseline) {
    totals.set(id, { ...(profiles.get(id) ?? { id, name, useInitials: true }), goals, assists });
  }
  const archivedDates = new Set(archivedRounds.map(round => round.date).filter(Boolean));
  for (const match of history) {
    if (baseline.length && (archivedDates.has(match.date) || (since && match.date < since))) continue;
    for (const entry of match.sides.flat()) {
      const profile = profiles.get(entry.id);
      if (!profile) continue;
      const total = totals.get(entry.id) ?? { ...profile, goals: null, assists: null };
      for (const stat of ['goals', 'assists']) {
        if (Number.isFinite(entry[stat])) total[stat] = (total[stat] ?? 0) + entry[stat];
      }
      totals.set(entry.id, total);
    }
  }
  return [...totals.values()];
}

export function pointsByPosition(players, matches, position) {
  const roleMatches = matches.map(match => {
    const sides = match.round == null ? match.sides : archivedLineup(match.sides);
    return { sides: sides.map(side => side.filter(player => positions[player.slot] === position)) };
  });
  return [...totalsAt(players, roleMatches).values()].filter(player => player.matches > 0);
}

function fixture(date, rotation, stats, goals, assists, cards = [], marketValues) {
  const sides = [players.slice(0, 8), players.slice(8)].map((squad, side) =>
    squad.map((_, slot) => {
      const player = players[(side * 8 + slot * 3 + rotation) % players.length];
      return {
        ...player,
        slot,
        points: stats[side][slot],
        marketValue: marketValues?.[side][slot] ?? null,
        goals: goals[side][slot],
        assists: assists[side][slot],
        card: cards.find(item => item[0] === side && item[1] === slot)?.[2],
      };
    }),
  );
  return { date, sides, score: sides.map(side => side.reduce((total, player) => total + player.goals, 0)) };
}

export const history = [
  fixture('2026-11-24', 3,
    [[3, 5, 3, 4, 7, 4, 6, 9], [3, 2, 4, 4, 6, 5, 7, 8]],
    [[0, 0, 0, 0, 1, 0, 1, 3], [0, 0, 0, 0, 1, 0, 1, 2]],
    [[0, 0, 0, 0, 2, 1, 1, 0], [0, 0, 0, 1, 0, 1, 1, 0]],
    [[0, 2, 'yellow'], [1, 3, 'red']],
    [[55, 70, 45, 50, 95, 60, 75, 120], [45, 40, 50, 65, 75, 55, 85, 100]]),
  fixture('2026-11-17', 7,
    [[3, 4, 2, 4, 5, 6, 3, 8], [5, 4, 3, 4, 8, 6, 7, 9]],
    [[0, 0, 0, 0, 1, 0, 0, 2], [0, 0, 0, 0, 2, 0, 1, 3]],
    [[0, 0, 0, 0, 0, 2, 0, 0], [0, 0, 0, 1, 1, 2, 1, 0]],
    [[0, 1, 'yellow']]),
  fixture('2026-11-10', 12,
    [[5, 4, 4, 4, 7, 5, 6, 8], [4, 4, 3, 5, 5, 7, 7, 8]],
    [[0, 0, 0, 0, 1, 0, 1, 2], [0, 0, 0, 0, 0, 1, 1, 2]],
    [[0, 0, 0, 0, 2, 0, 1, 0], [0, 1, 0, 0, 0, 1, 1, 0]]),
];

export function totalsAt(players, history, date) {
  const totals = new Map(players.map(player => [player.id, {
    ...player, points: 0, matches: 0, goals: 0, assists: 0,
  }]));
  for (const match of history) {
    if (date && (!match.date || match.date > date)) continue;
    for (const player of match.sides.flat()) {
      const total = totals.get(player.id);
      if (!total) continue;
      total.points += player.points;
      total.matches++;
      total.goals += player.goals ?? 0;
      total.assists += player.assists ?? 0;
    }
  }
  return totals;
}

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}
