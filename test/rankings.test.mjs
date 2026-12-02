import assert from 'node:assert/strict';
import test from 'node:test';
import { pointsByPosition, seasonStats } from '../preview/public/demo.js';
import { genericFields } from '../shared/publication.mjs';

test('worksheet totals keep unknown numbers distinct and add each eligible match once', () => {
  const players = [{ id: 1, name: 'Jugador de prueba' }, { id: 2, name: 'Otra ficha' }];
  const baseline = [{ id: 1, goals: 4, assists: null }];
  const archived = [{ date: '2099-01-03' }, { date: null }];
  const match = (date, ...entries) => ({ date, sides: [entries, []] });
  const result = seasonStats(players, baseline, [
    match('2099-01-01', { id: 1, goals: 10, assists: 10 }),
    match('2099-01-03', { id: 1, goals: 10, assists: 10 }),
    match('2099-01-02', { id: 1, goals: 2 }, { id: 2, goals: 0, assists: 1 }),
    match('2099-01-04', { id: 1, goals: 1 }),
  ], archived, '2099-01-02');
  assert.deepEqual(result.map(({ id, goals, assists }) => [id, goals, assists]), [
    [1, 7, null], [2, 0, 1],
  ]);
});

test('each position counts only the points played in that position, including archived posters', () => {
  const players = [{ id: 4, name: 'Jugador de prueba' }];
  const sides = [Array.from({ length: 8 }, (_, position) => ({ id: position + 1, points: 2 })),
    Array.from({ length: 8 }, (_, position) => ({ id: position + 9, points: 4 }))];
  const matches = [
    { round: 1, sides },
    { date: '2099-01-02', sides: [[{ id: 4, slot: 1, points: 5 }], []] },
    { date: '2099-01-03', sides: [[{ id: 4, slot: 7, points: 0 }], []] },
  ];
  assert.deepEqual(pointsByPosition(players, matches, 'Delantero').map(p => [p.points, p.matches]), [[2, 2]]);
  assert.deepEqual(pointsByPosition(players, matches, 'Defensa').map(p => [p.points, p.matches]), [[5, 1]]);
  assert.deepEqual(pointsByPosition(players, matches, 'Portería'), []);
});

test('without an imported baseline, a detailed historical match provides its recorded stats', () => {
  const date = '2099-01-03';
  const players = [{ id: 1, name: 'Jugador de prueba' }];
  const matches = [{ date, sides: [[{ id: 1, goals: 2, assists: 0 }], []] }];
  const [player] = seasonStats(players, [], matches, [{ date }], null);
  assert.deepEqual([player.goals, player.assists], [2, 0]);
});

test('generic posts require meaningful bounded title and text', () => {
  assert.deepEqual(genericFields({ title: '  Anuncio  ', text: 'Primera línea\nSegunda' }), {
    title: 'Anuncio', text: 'Primera línea\nSegunda',
  });
  for (const fields of [{}, { title: ' ', text: 'Texto' }, { title: 'OK', text: ' ' },
    { title: 'A'.repeat(121), text: 'Texto' }, { title: 'OK', text: 'A'.repeat(4001) }]) {
    assert.equal(genericFields(fields), null);
  }
});
