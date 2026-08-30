import assert from 'node:assert/strict';
import test from 'node:test';

import { createTaskCloudCommandRouter } from '../src/cloud-command-router.ts';

test('resolves a member context from trusted openId and ignores client role fields', () => {
  const calls = [];
  const router = createTaskCloudCommandRouter({
    resolveContext: openId => ({ kind: 'member', userId: openId, organizationId: 'org-1', memberProfileId: 'member-1', grants: [] }),
    memberHandler: { handle: request => { calls.push(request); return { ok: 'member' }; } },
    managerHandler: { handle: () => ({ ok: 'manager' }) },
  });

  const result = router.handle({ openId: 'wx-openid-1', command: 'task.mine', input: { role: 'manager', memberProfileId: 'member-2' } });

  assert.deepEqual(result, { ok: 'member' });
  assert.equal(calls[0].context.memberProfileId, 'member-1');
});

test('routes managers only after trusted context resolution', () => {
  const router = createTaskCloudCommandRouter({
    resolveContext: () => ({ kind: 'manager', userId: 'admin-1', organizationId: 'org-1', grants: [] }),
    memberHandler: { handle: () => ({ ok: 'member' }) },
    managerHandler: { handle: request => ({ ok: 'manager', userId: request.context.userId }) },
  });

  assert.deepEqual(router.handle({ openId: 'wx-openid-admin', command: 'task.submissions', input: {} }), { ok: 'manager', userId: 'admin-1' });
});

test('awaits CloudBase context resolution with a verified workspace selection', async () => {
  const selections = [];
  const router = createTaskCloudCommandRouter({
    resolveContext: async (openId, selection) => {
      selections.push({ openId, selection });
      return { kind: 'member', userId: 'member-user', organizationId: selection.organizationId, memberProfileId: 'member-a', grants: [] };
    },
    memberHandler: { handle: request => ({ ok: 'member', profile: request.context.memberProfileId }) },
    managerHandler: { handle: () => ({ ok: 'manager' }) },
  });

  const result = await router.handle({ openId: 'member-open-id', organizationId: 'org-1', managerId: 'manager-a', command: 'task.mine' });

  assert.deepEqual(result, { ok: 'member', profile: 'member-a' });
  assert.deepEqual(selections, [{ openId: 'member-open-id', selection: { organizationId: 'org-1', managerId: 'manager-a' } }]);
});
