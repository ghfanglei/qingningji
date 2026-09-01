import { spawnSync } from 'node:child_process';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');

await rm(dist, { recursive: true, force: true });
await mkdir(resolve(dist, 'src'), { recursive: true });

const compiled = spawnSync('tsc', ['-p', resolve(root, 'tsconfig.json')], {
  cwd: root,
  encoding: 'utf8',
  shell: process.platform === 'win32',
});
if (compiled.status !== 0) {
  process.stderr.write(compiled.stderr || compiled.stdout);
  process.exit(compiled.status ?? 1);
}

const html = (await readFile(resolve(root, 'index.html'), 'utf8')).replace('/src/main.ts', './src/main.js');
await writeFile(resolve(dist, 'index.html'), html);
const mainPath = resolve(dist, 'src/main.js');
const mainSource = await readFile(mainPath, 'utf8');
await writeFile(mainPath, mainSource.replace("'./App.js'", "'./App.js?v=20260901-2'"));
await cp(resolve(root, 'src/styles.css'), resolve(dist, 'src/styles.css'));
await cp(resolve(root, 'public/assets'), resolve(dist, 'assets'), { recursive: true });
await cp(resolve(root, 'public/templates'), resolve(dist, 'templates'), { recursive: true });
