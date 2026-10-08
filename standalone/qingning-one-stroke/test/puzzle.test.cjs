const test = require('node:test');
const assert = require('node:assert/strict');
const { makePuzzle, advancePath, dailyLevelIndex } = require('../game/puzzle');

const puzzle = makePuzzle({ size: 3, route: [0, 1, 2, 5, 4, 3] });

test('a stroke may visit an adjacent active dot and finish at the end', () => {
  let path = [0];
  for (const dot of [1, 2, 5, 4, 3]) path = advancePath(puzzle, path, dot).path;
  assert.deepEqual(path, [0, 1, 2, 5, 4, 3]);
  assert.equal(advancePath(puzzle, [0, 1, 2, 5, 4], 3).complete, true);
});

test('a stroke cannot jump, revisit a dot, or leave the puzzle', () => {
  assert.deepEqual(advancePath(puzzle, [0], 2).path, [0]);
  assert.deepEqual(advancePath(puzzle, [0, 1, 2], 1).path, [0, 1]);
  assert.deepEqual(advancePath(puzzle, [0, 1, 2, 5], 0).path, [0, 1, 2, 5]);
  assert.deepEqual(advancePath(puzzle, [0], 6).path, [0]);
});

test('the end dot cannot be entered before every required dot', () => {
  const loop = makePuzzle({ size: 3, route: [0, 1, 4, 3] });
  assert.deepEqual(advancePath(loop, [0], 3).path, [0]);
});

test('daily selection is stable for one date and changes across dates', () => {
  assert.equal(dailyLevelIndex('2026-10-08', 7), dailyLevelIndex('2026-10-08', 7));
  assert.notEqual(dailyLevelIndex('2026-10-08', 7), dailyLevelIndex('2026-10-09', 7));
});

test('daily puzzles are reproducible, solvable and varied', () => {
  const { generateDailyPuzzle } = require('../game/puzzle');
  const signatures = new Set();
  for (let day = 1; day <= 90; day++) {
    const key = new Date(Date.UTC(2026, 0, day)).toISOString().slice(0, 10);
    const generated = generateDailyPuzzle(key);
    assert.equal(generated.size, 5);
    assert.ok(generated.required >= 17);
    assert.deepEqual(generated.route, generateDailyPuzzle(key).route);
    signatures.add(generated.route.join(','));
  }
  assert.ok(signatures.size >= 80);
});
