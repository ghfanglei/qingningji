import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const appRoot = path.resolve(__dirname, '..');
const srcDir = path.join(appRoot, 'src');
const distDir = path.join(appRoot, 'dist');

function cleanDir(dir) {
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  fs.mkdirSync(dir, { recursive: true });
}

function copyStaticAssets(currentSrc, currentDist) {
  const entries = fs.readdirSync(currentSrc, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(currentSrc, entry.name);
    const distPath = path.join(currentDist, entry.name);

    if (entry.isDirectory()) {
      fs.mkdirSync(distPath, { recursive: true });
      copyStaticAssets(srcPath, distPath);
    } else if (!entry.name.endsWith('.ts')) {
      fs.copyFileSync(srcPath, distPath);
    }
  }
}

cleanDir(distDir);
execSync('pnpm exec tsc -p tsconfig.json', { cwd: appRoot, stdio: 'inherit' });
copyStaticAssets(srcDir, distDir);

console.log('[miniprogram] Build completed: src -> dist');
