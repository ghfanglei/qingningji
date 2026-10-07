import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../index.js', import.meta.url), 'utf8');

async function authorize(fromAppId) {
  const module = { exports: {} };
  const cloud = { DYNAMIC_CURRENT_ENV: 'env', init() {}, getWXContext: () => ({ FROM_APPID: fromAppId }) };
  vm.runInNewContext(source, { module, exports: module.exports, require: () => cloud });
  return module.exports.main();
}

test('allows only the Qingning attendance mini program to use the shared environment', async () => {
  const allowed = await authorize('wxab3ada00206265b7');
  assert.equal(allowed.errCode, 0);
  assert.equal(JSON.parse(allowed.auth).sourceAppId, 'wxab3ada00206265b7');
  assert.equal((await authorize('another-app')).errCode, -1);
  assert.equal((await authorize(undefined)).errCode, -1);
});
