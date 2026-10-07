import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const indexes = JSON.parse(await readFile(new URL('../cloudbase/indexes.json', import.meta.url), 'utf8')).indexes;
const collections = await readFile(new URL('../cloudbase/collections.md', import.meta.url), 'utf8');

test('declares persistent collections and query indexes for member correction review', () => {
  assert.match(collections, /memberChangeRequests/);
  assert.match(collections, /memberChangeLogs/);
  assert.ok(indexes.some((index) => index.collection === 'memberChangeRequests' && index.keys.organizationId === 1 && index.keys.managerId === 1 && index.keys.status === 1));
  assert.ok(indexes.some((index) => index.collection === 'memberChangeLogs' && index.keys.organizationId === 1 && index.keys.managerId === 1 && index.keys.memberProfileId === 1));
});
