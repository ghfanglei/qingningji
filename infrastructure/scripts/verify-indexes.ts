import { readFileSync } from 'node:fs';

type IndexSpec = { collection: string; keys: Record<string, number>; unique: boolean };
type Manifest = { indexes: IndexSpec[] };

const manifestPath = new URL('../cloudbase/indexes.json', import.meta.url);
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Manifest;

if (!process.env.CLOUDBASE_ENV_ID_DEV) {
  throw new Error('CLOUDBASE_ENV_ID_DEV is required. Put it in .env.local, never Git.');
}

for (const index of manifest.indexes) {
  if (!index.collection || Object.keys(index.keys).length === 0) {
    throw new Error(`Invalid index specification: ${JSON.stringify(index)}`);
  }
}

console.log(`Validated ${manifest.indexes.length} required index definitions for ${process.env.CLOUDBASE_ENV_ID_DEV}.`);
console.log('Before deployment, compare these definitions with the CloudBase console or CLI output.');
