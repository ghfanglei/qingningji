import assert from 'node:assert/strict';
import test from 'node:test';

import { checkinPublishBlockReason } from '../checkin-publish.ts';

test('explains why a check-in task cannot be published', () => {
  assert.match(checkinPublishBlockReason({ loading: true, approvedDeviceCount: 0, groupCount: 0 }), /正在读取/);
  assert.match(checkinPublishBlockReason({ loading: false, approvedDeviceCount: 0, groupCount: 0 }), /人员管理.*设备管理/);
  assert.match(checkinPublishBlockReason({ loading: false, approvedDeviceCount: 1, groupCount: 0 }), /建立群组/);
  assert.match(checkinPublishBlockReason({ loading: false, approvedDeviceCount: 0, groupCount: 1 }), /审核通过/);
  assert.equal(checkinPublishBlockReason({ loading: false, approvedDeviceCount: 1, groupCount: 1 }), '');
});
