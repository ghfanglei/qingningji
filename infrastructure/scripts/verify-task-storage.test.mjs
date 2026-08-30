import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const indexes = JSON.parse(await readFile(new URL('../cloudbase/indexes.json', import.meta.url), 'utf8')).indexes;
const collections = await readFile(new URL('../cloudbase/collections.md', import.meta.url), 'utf8');

test('declares persistent task submission storage and query indexes', () => {
  assert.match(collections, /taskParticipants/);
  assert.match(collections, /submissionVersion/);
  assert.match(collections, /taskSubmissions/);
  assert.ok(indexes.some((index) => index.collection === 'taskSubmissions' && index.keys.memberProfileId === 1 && index.keys.submittedAt === -1));
  assert.ok(indexes.some((index) => index.collection === 'taskSubmissions' && index.keys.organizationId === 1 && index.keys.managerId === 1 && index.keys.submittedAt === -1));
  assert.ok(indexes.some((index) => index.collection === 'taskSubmissions' && index.keys.taskId === 1 && index.keys.memberProfileId === 1 && index.keys.version === 1 && index.unique === true));
});

test('isolates claimed member identities by administrator workspace', () => {
  assert.ok(indexes.some((index) => index.collection === 'users' && index.keys.openId === 1 && index.unique === true));
  assert.ok(indexes.some((index) => index.collection === 'memberProfiles' && index.keys.organizationId === 1 && index.keys.managerId === 1 && index.keys.memberNo === 1 && index.unique === true));
  assert.ok(indexes.some((index) => index.collection === 'memberProfiles' && index.keys.userId === 1 && index.keys.organizationId === 1 && index.keys.managerId === 1));
});
