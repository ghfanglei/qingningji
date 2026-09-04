import assert from 'node:assert/strict';
import test from 'node:test';

import {
  entryPresentationFor,
  isActivityScanCancelled,
  resolveActivityLocator,
  validateEntryFields,
} from '../services/activity-entry.ts';

test('reads organization and activity from a direct mini program link', () => {
  assert.deepEqual(
    resolveActivityLocator({ organizationId: 'org-1', activityId: 'activity-8', entryMode: 'guest' }),
    { organizationId: 'org-1', activityId: 'activity-8' },
  );
});

test('reads organization and activity from an encoded mini program scene', () => {
  assert.deepEqual(
    resolveActivityLocator({ scene: encodeURIComponent('organizationId=org-1&activityId=activity-8&entryMode=guest') }),
    { organizationId: 'org-1', activityId: 'activity-8' },
  );
  assert.equal(resolveActivityLocator({ organizationId: 'org-1' }), undefined);
});

test('reads organization and activity from a scanned mini program path or url', () => {
  assert.deepEqual(
    resolveActivityLocator({ path: 'pages/claim/index?organizationId=org-2&activityId=activity-9' }),
    { organizationId: 'org-2', activityId: 'activity-9' },
  );
  assert.deepEqual(
    resolveActivityLocator({ path: 'https://one.qingningji.cn/checkin?organizationId=org-3&activityId=activity-10' }),
    { organizationId: 'org-3', activityId: 'activity-10' },
  );
});

test('recognizes WeChat scan cancellation without treating other failures as cancellation', () => {
  assert.equal(isActivityScanCancelled({ errMsg: 'scanCode:fail cancel' }), true);
  assert.equal(isActivityScanCancelled(new Error('scanCode:fail cancel')), true);
  assert.equal(isActivityScanCancelled({ errMsg: 'scanCode:fail permission denied' }), false);
});

test('defines distinct forms for roster, first registration, and guest attendance', () => {
  assert.deepEqual(entryPresentationFor('roster').fields.map((field) => field.name), ['name', 'memberNo']);
  assert.match(entryPresentationFor('roster').buttonText, /验证并签到/);

  assert.deepEqual(entryPresentationFor('self_registration').fields.map((field) => field.name), ['name', 'unit', 'memberNo']);
  assert.match(entryPresentationFor('self_registration').title, /登记身份/);

  assert.deepEqual(entryPresentationFor('guest').fields.map((field) => field.name), ['name', 'unit']);
  assert.match(entryPresentationFor('guest').description, /本次签到/);
});

test('validates only the fields required by the activity entry mode', () => {
  assert.match(validateEntryFields('roster', { name: '方磊', unit: '', memberNo: '' }) ?? '', /工号或学号/);
  assert.equal(validateEntryFields('self_registration', { name: '方磊', unit: '青柠集', memberNo: '20260001' }), undefined);
  assert.equal(validateEntryFields('guest', { name: '方磊', unit: '青柠集', memberNo: '' }), undefined);
  assert.match(validateEntryFields('guest', { name: '方磊', unit: '', memberNo: '' }) ?? '', /单位/);
});
