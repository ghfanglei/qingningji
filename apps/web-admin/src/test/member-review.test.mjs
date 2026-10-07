import assert from 'node:assert/strict';
import test from 'node:test';

import { createMemberReviewGateway } from '../services/member-review.ts';

test('loads member correction requests and logs only within the current administrator workspace', async () => {
  const calls = [];
  const gateway = createMemberReviewGateway(async (command, input) => {
    calls.push({ command, input });
    return command.endsWith('requests') ? [{ id: 'change-1', status: 'pending' }] : [{ id: 'log-1', action: 'approved' }];
  });

  const reviewData = await gateway.load({ organizationId: 'org-1', managerId: 'manager-a' });

  assert.deepEqual(reviewData.requests, [{ id: 'change-1', status: 'pending' }]);
  assert.deepEqual(reviewData.logs, [{ id: 'log-1', action: 'approved' }]);
  assert.deepEqual(calls, [
    { command: 'identity.member-change-requests', input: { organizationId: 'org-1', managerId: 'manager-a' } },
    { command: 'identity.member-change-logs', input: { organizationId: 'org-1', managerId: 'manager-a' } },
  ]);
});

test('sends an approval decision through the review endpoint with the administrator scope', async () => {
  const calls = [];
  const gateway = createMemberReviewGateway(async (command, input) => {
    calls.push({ command, input });
    return { id: 'change-1', status: 'approved' };
  });

  const result = await gateway.review({ organizationId: 'org-1', managerId: 'manager-a' }, 'change-1', 'approved');

  assert.equal(result.status, 'approved');
  assert.deepEqual(calls, [{
    command: 'identity.review-member-change-request',
    input: { organizationId: 'org-1', managerId: 'manager-a', requestId: 'change-1', decision: 'approved' },
  }]);
});
