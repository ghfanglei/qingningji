import assert from 'node:assert/strict';
import test from 'node:test';

import { createNotificationService } from '../src/index.ts';

test('keeps the message-center record when a subscription notification fails', async () => {
  const service = createNotificationService({ sendSubscription: async () => { throw new Error('denied'); } });
  const result = await service.notify({ userId: 'member-1', type: 'task.published', title: '新任务' });
  assert.equal(result.message.status, 'unread');
  assert.equal(result.subscriptionSent, false);
});
