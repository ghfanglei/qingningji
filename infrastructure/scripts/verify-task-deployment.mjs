import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const requiredCollections = ['users', 'memberProfiles', 'roleGrants', 'tasks', 'taskParticipants', 'taskSubmissions'];
const requiredIndexes = [
  { collection: 'users', keys: { openId: 1 }, unique: true },
  { collection: 'memberProfiles', keys: { organizationId: 1, managerId: 1, memberNo: 1 }, unique: true },
  { collection: 'memberProfiles', keys: { userId: 1, organizationId: 1, managerId: 1 }, unique: false },
  { collection: 'roleGrants', keys: { userId: 1, organizationId: 1, status: 1, endAt: 1 }, unique: false },
  { collection: 'tasks', keys: { organizationId: 1, status: 1, dueAt: 1 }, unique: false },
  { collection: 'taskParticipants', keys: { taskId: 1, memberProfileId: 1 }, unique: true },
  { collection: 'taskParticipants', keys: { memberProfileId: 1, status: 1 }, unique: false },
  { collection: 'taskSubmissions', keys: { memberProfileId: 1, submittedAt: -1 }, unique: false },
  { collection: 'taskSubmissions', keys: { organizationId: 1, managerId: 1, submittedAt: -1 }, unique: false },
  { collection: 'taskSubmissions', keys: { taskId: 1, memberProfileId: 1, version: 1 }, unique: true },
];

async function readJson(url) {
  return JSON.parse(await readFile(url, 'utf8'));
}

function hasIndex(indexes, required) {
  return indexes.some((candidate) =>
    candidate.collection === required.collection
    && candidate.unique === required.unique
    && JSON.stringify(candidate.keys) === JSON.stringify(required.keys));
}

export async function validateTaskDeployment(rootUrl = new URL('../../', import.meta.url)) {
  const config = await readJson(new URL('cloudbaserc.json', rootUrl));
  const taskFunction = config.functions?.find((candidate) => candidate.name === 'task');
  assert.ok(taskFunction, 'cloudbaserc.json must declare the task function.');
  assert.equal(config.functionRoot, 'cloudfunctions', 'Cloud function root must be cloudfunctions.');
  assert.equal(taskFunction.handler, 'index.main', 'Task handler must be index.main.');

  const functionUrl = new URL(`${config.functionRoot}/task/`, rootUrl);
  const packageJson = await readJson(new URL('package.json', functionUrl));
  assert.equal(packageJson.main, 'index.js', 'Task package main must be index.js.');
  assert.ok(packageJson.dependencies?.['wx-server-sdk'], 'Task package must declare wx-server-sdk.');
  await Promise.all([
    access(new URL('index.js', functionUrl)),
    access(new URL('runtime/task/src/cloud-function-bootstrap.js', functionUrl)),
    access(new URL('runtime/_shared/src/authorize.js', functionUrl)),
  ]);

  const collections = await readFile(new URL('infrastructure/cloudbase/collections.md', rootUrl), 'utf8');
  for (const collection of requiredCollections) {
    assert.ok(collections.includes('`' + collection + '`'), `Collection ${collection} is not documented.`);
  }

  const indexManifest = await readJson(new URL('infrastructure/cloudbase/indexes.json', rootUrl));
  for (const index of requiredIndexes) {
    assert.ok(hasIndex(indexManifest.indexes, index), `Required index is missing: ${index.collection} ${JSON.stringify(index.keys)}`);
  }

  const securityRules = await readJson(new URL('infrastructure/cloudbase/security-rules.json', rootUrl));
  const clientWritesDenied = securityRules.default === 'deny'
    && Array.isArray(securityRules.clientWrite?.allowed)
    && securityRules.clientWrite.allowed.length === 0;
  assert.ok(clientWritesDenied, 'CloudBase client writes must remain denied.');

  return {
    environmentId: config.envId,
    functionName: taskFunction.name,
    runtime: taskFunction.runtime,
    handler: taskFunction.handler,
    collectionCount: requiredCollections.length,
    indexCount: requiredIndexes.length,
    clientWritesDenied,
    packageReady: true,
  };
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === pathToFileURL(currentFile).href) {
  const report = await validateTaskDeployment();
  console.log(`Task preflight passed for ${report.environmentId}.`);
  console.log(`Validated ${report.collectionCount} collections, ${report.indexCount} indexes, and ${report.functionName}:${report.handler}.`);
}
