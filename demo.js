const names = [
  'Mateo', 'Álex', 'Dani', 'Hugo', 'Iván', 'Nico', 'Sergio', 'Leo',
  'Álvaro', 'Mario', 'Joel', 'Pablo', 'Óscar', 'Lucas', 'Adri', 'Bruno',
];

export const players = names.map((name, id) => ({ id, name }));
export const positions = ['Portería', 'Defensa', 'Defensa', 'Defensa', 'Medio', 'Medio', 'Medio', 'Delantero'];
export const teams = ['Blanco', 'Negro'];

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
  const totals = players.map(player => ({ ...player, points: 0, matches: 0, goals: 0, assists: 0 }));
  for (const match of history.filter(match => !date || match.date <= date)) {
    for (const player of match.sides.flat()) {
      totals[player.id].points += player.points;
      totals[player.id].matches++;
      totals[player.id].goals += player.goals;
      totals[player.id].assists += player.assists;
    }
  }
  return totals;
}

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}
