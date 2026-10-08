const test = require('node:test');
const assert = require('node:assert/strict');
const { LEVELS } = require('../game/levels');
const { makePuzzle } = require('../game/puzzle');

test('every shipped level is a solvable path with a distinct name', () => {
  assert.ok(LEVELS.length >= 8);
  assert.equal(new Set(LEVELS.map((level) => level.id)).size, LEVELS.length);
  for (const level of LEVELS) {
    const puzzle = makePuzzle(level);
    let path = [puzzle.start];
    for (const dot of puzzle.route.slice(1)) {
      const result = require('../game/puzzle').advancePath(puzzle, path, dot);
      assert.equal(result.changed, true, level.id);
      path = result.path;
    }
    assert.equal(path.length, puzzle.required, level.id);
  }
});
