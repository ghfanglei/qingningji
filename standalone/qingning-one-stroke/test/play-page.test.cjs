const test = require('node:test');
const assert = require('node:assert/strict');
const { LEVELS } = require('../game/levels');

function makePage(options) {
  const memory = {};
  let definition;
  global.Page = (value) => { definition = value; };
  global.wx = {
    getStorageSync(key) { return memory[key]; },
    setStorageSync(key, value) { memory[key] = value; },
    setNavigationBarTitle() {},
  };
  delete require.cache[require.resolve('../pages/play/index')];
  require('../pages/play/index');
  const page = { ...definition, data: { ...definition.data }, setData(update) { Object.assign(this.data, update); } };
  page.onLoad(options);
  page.boardRect = { left: 0, top: 0, width: 300, height: 300 };
  return { page, memory };
}

function touch(dot, size) {
  return { touches: [{ clientX: 300 * (12 + (dot % size) * 76 / (size - 1)) / 100,
    clientY: 300 * (12 + Math.floor(dot / size) * 76 / (size - 1)) / 100 }] };
}

test('dragging through a level stores completion and a best time', () => {
  const { page, memory } = makePage({ level: '0' });
  const route = LEVELS[0].route;
  page.onTouchStart(touch(route[0], 3));
  for (const dot of route.slice(1)) page.onTouchMove(touch(dot, 3));
  assert.equal(page.data.complete, true);
  assert.equal(memory.oneStrokeProgressV1[LEVELS[0].id], true);
  assert.ok(memory.oneStrokeBestV1[LEVELS[0].id] >= 1);
});

test('the daily puzzle stores a daily result without marking practice complete', () => {
  const { page, memory } = makePage({ mode: 'daily' });
  const route = page.puzzle.route;
  page.onTouchStart(touch(route[0], page.puzzle.size));
  for (const dot of route.slice(1)) page.onTouchMove(touch(dot, page.puzzle.size));
  assert.equal(page.data.complete, true);
  assert.equal(memory.oneStrokeProgressV1, undefined);
  assert.ok(memory.oneStrokeDailyV1[page.dateKey] >= 1);
});
