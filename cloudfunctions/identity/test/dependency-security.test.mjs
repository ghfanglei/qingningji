import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { sprintf, vsprintf } = require('../vendor/safe-sprintf-js/index.cjs');

test('the deployable sprintf replacement remains argparse-compatible', () => {
  assert.equal(sprintf('hello %(name)s', { name: '青柠' }), 'hello 青柠');
  assert.equal(sprintf('%04d', 12), '0012');
  assert.equal(sprintf('ignored %r', 'x'), 'ignored "x"');
  assert.equal(vsprintf('%s %d', ['items', 2]), 'items 2');
});

test('the deployable sprintf replacement rejects denial-of-service precision', () => {
  assert.throws(() => sprintf('%.1000000f', 1), /precision must be between/);
  assert.equal(sprintf('%.2f', 1.25), '1.25');
});
