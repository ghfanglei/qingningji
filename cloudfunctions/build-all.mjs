import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

const FUNCTIONS = [
  'cloudbase_auth',
  'api-gateway',
  'svc-core',
  'svc-checkin',
  'svc-task',
  'svc-agent',
];

execSync('pnpm --filter @qingning/shared build', { cwd: repoRoot, stdio: 'inherit' });

for (const fn of FUNCTIONS) {
  const fnDir = path.join(__dirname, fn);
  const tsconfig = path.join(fnDir, 'tsconfig.json');
  if (fs.existsSync(tsconfig)) {
    execSync('pnpm exec tsc -p tsconfig.json', { cwd: fnDir, stdio: 'inherit' });
  }
  const entry = path.join(fnDir, 'index.js');
  if (!fs.existsSync(entry)) {
    throw new Error(`Missing entrypoint for cloud function: ${fn}`);
  }
  console.log(`[cloudfunctions] verified ${fn}`);
}

console.log('[cloudfunctions] All 6 cloud functions built and verified.');
