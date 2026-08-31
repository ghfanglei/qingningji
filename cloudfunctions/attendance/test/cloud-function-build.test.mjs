import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const attendanceDirectory = fileURLToPath(new URL('..', import.meta.url));

test('builds a WeChat-compatible CommonJS attendance cloud function package', async () => {
  const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(packageJson.main, 'index.js');
  assert.equal(packageJson.type, 'commonjs');
  assert.equal(packageJson.dependencies['wx-server-sdk'], '3.0.1');
  assert.equal(packageJson.devDependencies.typescript, '5.8.3');

  const entryPath = fileURLToPath(new URL('../index.js', import.meta.url));
  const harness = `
    const Module = require('node:module');
    const originalLoad = Module._load;
    const initCalls = [];
    const cloud = {
      DYNAMIC_CURRENT_ENV: 'dynamic-current-environment',
      init(options) { initCalls.push(options); },
      database() { return {}; },
      getWXContext() { return { OPENID: 'trusted-open-id' }; },
    };
    Module._load = function(request, parent, isMain) {
      if (request === 'wx-server-sdk') return cloud;
      return originalLoad.call(this, request, parent, isMain);
    };
    const entry = require(${JSON.stringify(entryPath)});
    process.stdout.write(JSON.stringify({ mainType: typeof entry.main, initCalls }));
  `;
  const result = spawnSync(process.execPath, ['-e', harness], { cwd: attendanceDirectory, encoding: 'utf8' });

  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { mainType: 'function', initCalls: [{ env: 'dynamic-current-environment' }] });
});
