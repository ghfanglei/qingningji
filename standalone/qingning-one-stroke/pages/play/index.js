const { LEVELS } = require('../../game/levels');
const { makePuzzle, advancePath, generateDailyPuzzle } = require('../../game/puzzle');

function todayKey() {
  const today = new Date(Date.now() + 8 * 60 * 60 * 1000);
  return `${today.getUTCFullYear()}-${String(today.getUTCMonth() + 1).padStart(2, '0')}-${String(today.getUTCDate()).padStart(2, '0')}`;
}
function pointFor(dot, size) {
  return { x: 12 + (dot % size) * 76 / (size - 1), y: 12 + Math.floor(dot / size) * 76 / (size - 1) };
}

Page({
  data: {
    title: '', kicker: '', levelNumber: '', dots: [], lines: [], visited: 0, required: 0,
    status: '按住绿色起点，滑过所有白点。', complete: false, seconds: 0, bestSeconds: 0,
    daily: false, hasNext: false,
  },
  onLoad(options) {
    this.daily = options.mode === 'daily';
    this.dateKey = todayKey();
    const parsed = Number(options.level);
    const index = Number.isInteger(parsed) && parsed >= 0 && parsed < LEVELS.length ? parsed : 0;
    this.levelIndex = index;
    this.level = this.daily ? { id: 'daily-' + this.dateKey, name: '今日一笔' } : LEVELS[index];
    this.puzzle = this.daily ? generateDailyPuzzle(this.dateKey) : makePuzzle(this.level);
    this.path = [];
    this.dragging = false;
    this.boardRect = null;
    const saved = wx.getStorageSync(this.daily ? 'oneStrokeDailyV1' : 'oneStrokeBestV1') || {};
    const bestSeconds = saved[this.daily ? this.dateKey : this.level.id] || 0;
    this.setData({
      title: this.daily ? '今日一笔' : this.level.name,
      kicker: this.daily ? this.dateKey.replace(/-/g, '.') : '第 ' + String(index + 1).padStart(2, '0') + ' 关',
      levelNumber: String(index + 1).padStart(2, '0'),
      daily: this.daily, hasNext: !this.daily && index < LEVELS.length - 1,
      required: this.puzzle.required, bestSeconds,
    });
    this.renderPath();
    wx.setNavigationBarTitle({ title: this.daily ? '今日挑战' : this.level.name });
  },
  onReady() { this.measureBoard(); },
  measureBoard() {
    wx.createSelectorQuery().in(this).select('#puzzle-board').boundingClientRect((rect) => {
      if (rect) this.boardRect = rect;
      else setTimeout(() => this.measureBoard(), 100);
    }).exec();
  },
  dotAt(point) {
    if (!this.boardRect) return null;
    const size = this.puzzle.size;
    const spacing = this.boardRect.width * .76 / (size - 1);
    let nearest = null;
    let distance = spacing * .4;
    for (const id of this.puzzle.active) {
      const position = pointFor(id, size);
      const dx = point.x - this.boardRect.width * position.x / 100;
      const dy = point.y - this.boardRect.height * position.y / 100;
      const candidate = Math.hypot(dx, dy);
      if (candidate < distance) { nearest = id; distance = candidate; }
    }
    return nearest;
  },
  touchPoint(event) {
    const touch = event.touches[0] || event.changedTouches[0];
    if (!touch || !this.boardRect) return null;
    return { x: touch.clientX - this.boardRect.left, y: touch.clientY - this.boardRect.top };
  },
  onTouchStart(event) {
    if (this.data.complete) return;
    const point = this.touchPoint(event);
    if (!point) return;
    if (this.dotAt(point) !== this.puzzle.start) {
      this.setData({ status: '从绿色起点开始画。' });
      return;
    }
    this.dragging = true;
    this.lastPoint = point;
    this.startedAt = Date.now();
    this.path = [this.puzzle.start];
    this.setData({ status: '很好，继续经过所有白点。' });
    this.renderPath();
  },
  onTouchMove(event) {
    if (!this.dragging || this.data.complete) return;
    const point = this.touchPoint(event);
    if (!point) return;
    const distance = Math.hypot(point.x - this.lastPoint.x, point.y - this.lastPoint.y);
    const spacing = this.boardRect.width * .76 / (this.puzzle.size - 1);
    const samples = Math.max(1, Math.ceil(distance / (spacing / 3)));
    let changed = false;
    let finished = false;
    for (let index = 1; index <= samples; index++) {
      const sample = {
        x: this.lastPoint.x + (point.x - this.lastPoint.x) * index / samples,
        y: this.lastPoint.y + (point.y - this.lastPoint.y) * index / samples,
      };
      const dot = this.dotAt(sample);
      if (dot === null) continue;
      const result = advancePath(this.puzzle, this.path, dot);
      if (result.changed) { this.path = result.path; changed = true; }
      if (result.complete) { finished = true; break; }
    }
    this.lastPoint = point;
    if (changed) this.renderPath();
    if (finished) this.finish();
  },
  onTouchEnd() {
    if (!this.dragging) return;
    this.dragging = false;
    if (!this.data.complete) this.setData({ status: `还差 ${this.puzzle.required - this.path.length} 个点。再从起点试一次。` });
  },
  renderPath() {
    const size = this.puzzle.size;
    const used = new Set(this.path);
    const dots = Array.from({ length: size * size }, (_, id) => {
      const position = pointFor(id, size);
      return {
        id, left: position.x, top: position.y, active: this.puzzle.active.includes(id),
        used: used.has(id), start: id === this.puzzle.start, end: id === this.puzzle.end,
      };
    });
    const lines = this.path.slice(1).map((dot, index) => {
      const from = pointFor(this.path[index], size);
      const to = pointFor(dot, size);
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      return { id: index, left: from.x, top: from.y, width: Math.hypot(dx, dy), angle: Math.atan2(dy, dx) * 180 / Math.PI };
    });
    this.setData({ dots, lines, visited: this.path.length });
  },
  finish() {
    this.dragging = false;
    const seconds = Math.max(1, Math.round((Date.now() - this.startedAt) / 1000));
    const progress = wx.getStorageSync('oneStrokeProgressV1') || {};
    if (!this.daily) {
      progress[this.level.id] = true;
      wx.setStorageSync('oneStrokeProgressV1', progress);
    }
    const storageKey = this.daily ? 'oneStrokeDailyV1' : 'oneStrokeBestV1';
    const resultKey = this.daily ? this.dateKey : this.level.id;
    const best = wx.getStorageSync(storageKey) || {};
    if (!best[resultKey] || seconds < best[resultKey]) best[resultKey] = seconds;
    wx.setStorageSync(storageKey, best);
    this.setData({ complete: true, seconds, bestSeconds: best[resultKey], status: '漂亮！所有亮点都连起来了。' });
  },
  restart() {
    this.path = [];
    this.dragging = false;
    this.setData({ complete: false, status: '按住绿色起点，滑过所有白点。' });
    this.renderPath();
  },
  nextLevel() {
    if (this.data.hasNext) wx.redirectTo({ url: `/pages/play/index?level=${this.levelIndex + 1}` });
    else wx.reLaunch({ url: '/pages/home/index' });
  },
  onShareAppMessage() {
    return { title: this.data.complete ? `我在青柠一笔画用了 ${this.data.seconds} 秒，你来试试？` : '青柠一笔画，来挑战这一笔', path: this.daily ? '/pages/play/index?mode=daily' : `/pages/play/index?level=${this.levelIndex}` };
  },
});
