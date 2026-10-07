import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '../apps/miniprogram');
const compiler = resolve(project, '../web-admin/node_modules/typescript/bin/tsc');

function sources(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? sources(path) : entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts') ? [path] : [];
  });
}

const entries = [join(project, 'app.ts'), ...['services', 'pages', 'components'].flatMap((name) => sources(join(project, name)))];
const result = spawnSync(process.execPath, [compiler, '--noCheck', '--target', 'ES2020', '--module', 'commonjs', '--moduleResolution', 'node', '--rootDir', project, '--outDir', project, ...entries], { stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
