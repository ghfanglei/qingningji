import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const { createMiniProgramCode } = createRequire(import.meta.url)('../mini-program-code.js');
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1]);
const jpeg = Buffer.from([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 1]);

test('server generates a WeChat Mini Program code with a short scene and cached token', async () => {
  const calls = [];
  const request = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    return url.endsWith('stable_token')
      ? { ok: true, async json() { return { access_token: 'token', expires_in: 7200 }; } }
      : { ok: true, async arrayBuffer() { return png; } };
  };
  const createCode = createMiniProgramCode({ appId: 'wx-id', appSecret: 'secret', request, now: () => 0 });
  const scene = 'abcdefghijklmnopqrstuv';
  assert.equal(await createCode(scene), `data:image/png;base64,${png.toString('base64')}`);
  await createCode(scene);
  assert.equal(calls.filter(({ url }) => url.endsWith('stable_token')).length, 1);
  assert.equal(calls[1].body.scene, scene);
  assert.equal(calls[1].body.page, 'pages/web-login/index');
  assert.equal(calls[1].body.env_version, 'release');
});

test('server can generate a code for the uploaded trial version', async () => {
  const calls = [];
  const request = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    return url.endsWith('stable_token')
      ? { ok: true, async json() { return { access_token: 'token', expires_in: 7200 }; } }
      : { ok: true, async arrayBuffer() { return jpeg; } };
  };
  const createCode = createMiniProgramCode({ appId: 'wx-id', appSecret: 'secret', envVersion: 'trial', request, now: () => 0 });
  await createCode('abcdefghijklmnopqrstuv');
  assert.equal(calls[1].body.env_version, 'trial');
});

test('server rejects an unknown Mini Program environment version', () => {
  assert.throws(() => createMiniProgramCode({ appId: 'wx-id', appSecret: 'secret', envVersion: 'preview' }), /environment version/);
});

test('server accepts the JPEG Mini Program code returned by WeChat', async () => {
  const request = async (url) => url.endsWith('stable_token')
    ? { ok: true, async json() { return { access_token: 'token', expires_in: 7200 }; } }
    : { ok: true, async arrayBuffer() { return jpeg; } };
  const createCode = createMiniProgramCode({ appId: 'wx-id', appSecret: 'secret', request, now: () => 0 });
  assert.equal(await createCode('abcdefghijklmnopqrstuv'), `data:image/jpeg;base64,${jpeg.toString('base64')}`);
});

test('server rejects missing credentials and non-image WeChat errors', async () => {
  await assert.rejects(() => createMiniProgramCode({ appId: 'wx-id' })('abcdefghijklmnopqrstuv'), /credentials/);
  const createCode = createMiniProgramCode({ appId: 'wx-id', appSecret: 'secret', request: async (url) => url.endsWith('stable_token')
    ? { ok: true, async json() { return { access_token: 'token', expires_in: 7200 }; } }
    : { ok: true, status: 200, async arrayBuffer() { return Buffer.from('{"errcode":41030}'); } } });
  await assert.rejects(() => createCode('abcdefghijklmnopqrstuv'), /41030/);
});
