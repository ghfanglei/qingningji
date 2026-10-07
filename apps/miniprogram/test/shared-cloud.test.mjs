import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../services/cloud.js', import.meta.url), 'utf8');

test('uses the mini program own environment to initialize and the shared environment for functions', async () => {
  const calls = [];
  const module = { exports: {} };
  class SharedCloud {
    constructor(config) { calls.push(['shared', config]); }
    async init() { calls.push(['shared-init']); }
    async callFunction(options) { calls.push(['function', options]); return { result: { status: 'confirmed' } }; }
  }
  const wx = { cloud: { init(config) { calls.push(['own', config]); }, Cloud: SharedCloud } };
  vm.runInNewContext(source, { module, exports: module.exports, wx, Promise });
  await module.exports.initCloud();
  await module.exports.callCommand('identity', { command: 'identity.session' });
  assert.equal(calls[0][1].env, 'cloud1-d1gwxq3st91897b65');
  assert.equal(calls[1][1].resourceAppid, 'wxeb311b137180221c');
  assert.equal(calls[1][1].resourceEnv, 'cloud1-d9gk91ogm6d9095ed');
  assert.equal(calls[3][1].name, 'identity');
});
