import assert from 'node:assert/strict';
import test from 'node:test';

import { createMemberWorkspaceGateway } from '../services/member-workspace.ts';

test('loads member and group data through the current administrator workspace scope', async () => {
  const calls = [];
  const gateway = createMemberWorkspaceGateway(async (command, input) => {
    calls.push({ command, input });
    return command.endsWith('members') ? [{ id: 'member-1', name: '林青', memberNo: '20260001', groups: ['秋季成员'] }] : [{ name: '秋季成员', memberCount: 1 }];
  });

  const workspace = await gateway.load({ organizationId: 'org-1', managerId: 'manager-a' });

  assert.equal(workspace.members[0].name, '林青');
  assert.equal(workspace.groups[0].memberCount, 1);
  assert.deepEqual(calls, [
    { command: 'identity.members', input: { organizationId: 'org-1', managerId: 'manager-a' } },
    { command: 'identity.groups', input: { organizationId: 'org-1', managerId: 'manager-a' } },
  ]);
});
