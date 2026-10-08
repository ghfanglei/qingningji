const LEVELS = [
  { id: 'first-line', name: '点亮第一笔', size: 3, route: [0, 1, 2, 5, 8] },
  { id: 'turn-corner', name: '拐个弯', size: 3, route: [0, 3, 6, 7, 8, 5, 2] },
  { id: 'little-snake', name: '小青蛇', size: 3, route: [6, 3, 0, 1, 2, 5, 8, 7] },
  { id: 'window', name: '绕过窗口', size: 4, route: [0, 1, 2, 3, 7, 11, 10, 9, 8, 12, 13, 14, 15] },
  { id: 'leaf', name: '一片青柠叶', size: 4, route: [4, 0, 1, 5, 6, 2, 3, 7, 11, 10, 9, 13, 12] },
  { id: 'spiral', name: '柠檬旋涡', size: 5, route: [0, 1, 2, 3, 4, 9, 14, 19, 24, 23, 22, 21, 20, 15, 10, 5, 6, 7, 8, 13, 18, 17, 16, 11, 12] },
  { id: 'river', name: '弯弯的小河', size: 5, route: [0, 5, 10, 15, 20, 21, 16, 11, 6, 1, 2, 7, 12, 17, 22, 23, 18, 13, 8, 3, 4, 9, 14, 19, 24] },
  { id: 'finale', name: '一笔到底', size: 5, route: [10, 5, 0, 1, 6, 11, 12, 7, 2, 3, 4, 9, 8, 13, 18, 17, 16, 15, 20, 21, 22, 23, 24, 19, 14] },
];

module.exports = { LEVELS };
