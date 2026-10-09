import assert from 'node:assert/strict';
import test from 'node:test';

import * as auth from '../services/auth.ts';

const { AuthRequestError, memberNoText, waitForWebLoginConfirmation, webSessionFromResponse } = auth;

test('web session selects a real authorized organization and preserves its permissions', () => {
  const session = webSessionFromResponse({ userId: 'user-1', organizations: [{ id: 'org-1', name: '青柠组织', role: 'admin', permissions: ['member.manage'], displayName: '林老师' }] });
  assert.deepEqual(session, { hasWebAccess: true, role: 'admin', permissions: ['member.manage'], displayName: '林老师', organizationName: '青柠组织', organizationId: 'org-1', managerId: 'user-1' });
});

test('web session rejects an account with no management grant', () => {
  assert.equal(webSessionFromResponse({ userId: 'user-1', organizations: [] }), undefined);
});

test('web session carries the manager roster number for the selected organization', () => {
  const session = webSessionFromResponse({
    userId: 'user-1',
    organizations: [{ id: 'org-1', name: '青柠组织', role: 'admin', permissions: [], displayName: '林老师' }],
    memberOrganizations: [{ id: 'org-2', memberNo: 'OTHER' }, { id: 'org-1', memberNo: 'T001' }],
  });
  assert.equal(session?.memberNo, 'T001');
  assert.equal(memberNoText(session), '学号 / 工号：T001');
});

test('management account omits the roster number label when no identity is claimed', () => {
  assert.equal(memberNoText({ hasWebAccess: true, role: 'super_admin', permissions: [], displayName: '管理员', organizationName: '青柠组织', organizationId: 'org-1', managerId: 'user-1' }), '');
});

test('super administrator lands in management even from an old claim link', () => {
  const session = webSessionFromResponse({ userId: 'super-1', organizations: [{ id: 'org-1', name: '青柠集ONE', role: 'super_admin', permissions: [], displayName: '管理员' }] });
  assert.equal(auth.routeAfterSignIn?.(session, '#/claim'), '#/members');
  assert.equal(auth.routeAfterSignIn?.(session, '#/apply'), '#/members');
  assert.equal(auth.routeAfterSignIn?.(session, '#/tasks'), '#/tasks');
  assert.equal(auth.routeAfterSignIn?.(session, '#/claim-personal'), '#/claim-personal');
});

test('QR polling recovers from a temporary gateway failure before confirmation', async () => {
  let calls = 0;
  const messages = [];
  const result = await waitForWebLoginConfirmation({
    expiresAt: '2026-10-04T13:05:00.000Z', now: () => Date.parse('2026-10-04T13:00:00.000Z'),
    wait: async () => {}, isCurrent: () => true, onStatus: (message) => messages.push(message),
    poll: async () => { calls += 1; if (calls === 1) throw new AuthRequestError(502, 'Gateway unavailable'); return { status: 'confirmed' }; },
  });
  assert.equal(result, 'confirmed');
  assert.equal(calls, 2);
  assert.match(messages[0], /重试/);
});

test('QR polling stops on an invalid challenge', async () => {
  await assert.rejects(() => waitForWebLoginConfirmation({
    expiresAt: '2026-10-04T13:05:00.000Z', now: () => Date.parse('2026-10-04T13:00:00.000Z'),
    wait: async () => {}, isCurrent: () => true, onStatus: () => {},
    poll: async () => { throw new AuthRequestError(400, 'Login challenge is invalid.'); },
  }), /invalid/);
});
