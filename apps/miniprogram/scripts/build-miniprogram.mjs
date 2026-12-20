import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const appRoot = path.resolve(__dirname, '..');
const srcDir = path.join(appRoot, 'src');
const distDir = path.join(appRoot, 'dist');

function copyStaticAssets(currentSrc, currentDist) {
  fs.mkdirSync(currentDist, { recursive: true });
  const entries = fs.readdirSync(currentSrc, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(currentSrc, entry.name);
    const distPath = path.join(currentDist, entry.name);

    if (entry.isDirectory()) {
      copyStaticAssets(srcPath, distPath);
    } else if (!entry.name.endsWith('.ts')) {
      fs.copyFileSync(srcPath, distPath);
    }
  }
}

// 避免清空整个 dist/ 目录触发微信开发者工具监听报错（未找到 dist/app.json）
fs.mkdirSync(distDir, { recursive: true });
copyStaticAssets(srcDir, distDir);
execSync('pnpm exec tsc -p tsconfig.json', { cwd: appRoot, stdio: 'inherit' });

console.log('[miniprogram] Build completed: src -> dist');
