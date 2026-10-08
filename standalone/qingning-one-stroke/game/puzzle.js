function makePuzzle(input) {
  const size = input.size;
  const route = [...input.route];
  if (!Number.isInteger(size) || size < 2 || route.length < 2) throw new Error('Invalid puzzle.');
  const active = new Set();
  for (const dot of route) {
    if (!Number.isInteger(dot) || dot < 0 || dot >= size * size || active.has(dot)) throw new Error('Invalid puzzle route.');
    const previous = route[active.size - 1];
    if (active.size && Math.abs(Math.floor(previous / size) - Math.floor(dot / size)) + Math.abs(previous % size - dot % size) !== 1) {
      throw new Error('Puzzle route must use adjacent dots.');
    }
    active.add(dot);
  }
  return { size, route, active: [...active], start: route[0], end: route[route.length - 1], required: route.length };
}

function advancePath(puzzle, path, dot) {
  const same = { path, complete: false, changed: false };
  if (!Number.isInteger(dot) || !puzzle.active.includes(dot) || !path.length) return same;
  const current = path[path.length - 1];
  if (dot === current) return same;
  const adjacent = Math.abs(Math.floor(current / puzzle.size) - Math.floor(dot / puzzle.size))
    + Math.abs(current % puzzle.size - dot % puzzle.size) === 1;
  if (!adjacent) return same;
  if (path.length > 1 && dot === path[path.length - 2]) return { path: path.slice(0, -1), complete: false, changed: true };
  if (path.includes(dot) || (dot === puzzle.end && path.length !== puzzle.required - 1)) return same;
  const next = [...path, dot];
  return { path: next, complete: next.length === puzzle.required && dot === puzzle.end, changed: true };
}

function dailyLevelIndex(dateKey, total) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !Number.isInteger(total) || total < 1) throw new Error('Invalid daily selection.');
  return Math.floor(Date.parse(dateKey + 'T00:00:00Z') / 86400000) % total;
}

function generateDailyPuzzle(dateKey) {
  const day = Math.floor(Date.parse(dateKey + 'T00:00:00Z') / 86400000);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !Number.isFinite(day)) throw new Error('Invalid daily date.');
  let seed = ((day ^ 0x9e3779b9) >>> 0) || 1;
  function random(max) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) % max;
  }
  const size = 5;
  const target = 17 + day % 8;
  let budget = 50000;
  function search(route, visited) {
    if (route.length === target) return true;
    if (--budget <= 0) return false;
    const current = route[route.length - 1];
    const row = Math.floor(current / size);
    const col = current % size;
    const choices = [];
    if (row > 0) choices.push(current - size);
    if (row < size - 1) choices.push(current + size);
    if (col > 0) choices.push(current - 1);
    if (col < size - 1) choices.push(current + 1);
    for (let index = choices.length - 1; index > 0; index--) {
      const other = random(index + 1);
      [choices[index], choices[other]] = [choices[other], choices[index]];
    }
    for (const next of choices) {
      if (visited.has(next)) continue;
      visited.add(next);
      route.push(next);
      if (search(route, visited)) return true;
      route.pop();
      visited.delete(next);
    }
    return false;
  }
  for (let attempt = 0; attempt < size * size && budget > 0; attempt++) {
    const start = random(size * size);
    const route = [start];
    if (search(route, new Set(route))) return makePuzzle({ size, route });
  }
  return makePuzzle({ size, route: [0, 1, 2, 3, 4, 9, 14, 19, 24, 23, 22, 21, 20, 15, 10, 5, 6, 7, 8, 13, 18, 17, 16, 11, 12] });
}

module.exports = { makePuzzle, advancePath, dailyLevelIndex, generateDailyPuzzle };
