import assert from 'node:assert/strict';
import test from 'node:test';

import { challengeIdFromScan, scanAndConfirmWebLogin, webLoginScanError } from '../services/web-login.ts';

test('accepts only Qingning web login QR challenges', () => {
  assert.equal(challengeIdFromScan('qingningji-web-login:Abc_123-xyz'), 'Abc_123-xyz');
  assert.equal(challengeIdFromScan('https://example.com/?challengeId=Abc_123-xyz'), undefined);
  assert.equal(challengeIdFromScan('qingningji-web-login:../bad'), undefined);
});

test('home and profile scanners share explicit browser login confirmation', async () => {
  let submitted = '';
  const result = await scanAndConfirmWebLogin({
    scan: async () => ({ result: 'qingningji-web-login:Abc_123-xyz' }),
    confirm: async () => ({ confirm: true }),
    submit: async (challengeId) => { submitted = challengeId; return { result: { status: 'confirmed' } }; },
  });
  assert.equal(result, 'confirmed');
  assert.equal(submitted, 'Abc_123-xyz');
  assert.equal(await scanAndConfirmWebLogin({
    scan: async () => ({ result: 'qingningji-web-login:Abc_123-xyz' }),
    confirm: async () => ({ confirm: false }),
    submit: async () => { throw new Error('should not submit'); },
  }), 'cancelled');
  await assert.rejects(() => scanAndConfirmWebLogin({
    scan: async () => ({ result: 'activity QR' }),
    confirm: async () => ({ confirm: true }),
    submit: async () => {},
  }), /INVALID_WEB_LOGIN_QR/);
  assert.equal(webLoginScanError(new Error('INVALID_WEB_LOGIN_QR')), '这不是青柠集网页登录二维码。');
  await assert.rejects(() => scanAndConfirmWebLogin({
    scan: async () => ({ result: 'qingningji-web-login:Abc_123-xyz' }),
    confirm: async () => ({ confirm: true }),
    submit: async () => ({ result: { status: 'denied' } }),
  }), /WEB_LOGIN_CONFIRM_FAILED/);
});
