import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'dist', 'index.html');
const destination = join(root, 'release', 'modelscope-static');
const metadata = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));

let html;
try {
  html = await readFile(source, 'utf8');
} catch (error) {
  if (error.code === 'ENOENT') throw new Error('缺少 dist/index.html。请先运行 npm run build，再执行打包。');
  throw error;
}

// A source Vite entry is not a deployable Static artifact.
if (!/<html\b/i.test(html) || !/<canvas\b/i.test(html) || !/<script\b/i.test(html)) {
  throw new Error('dist/index.html 不是包含场景与脚本的完整游戏入口。');
}
if (/<script\b[^>]*\bsrc\s*=/i.test(html)
  || /<link\b[^>]*\brel\s*=\s*["']stylesheet["'][^>]*\bhref\s*=/i.test(html)
  || /<link\b[^>]*\bhref\s*=[^>]*\brel\s*=\s*["']stylesheet["']/i.test(html)
  || /["']\/?src\/[^"']+\.tsx?["']/i.test(html)) {
  throw new Error('产物仍引用外部脚本/样式或 TypeScript 源码；请检查单文件构建配置。');
}

const notices = await readFile(join(root, 'deploy', 'THIRD_PARTY_NOTICES.txt'), 'utf8');
if (!html.includes('FOLDLIGHT THIRD-PARTY NOTICES')) {
  html += `\n<!-- FOLDLIGHT THIRD-PARTY NOTICES\n${notices.replaceAll('--', '—')}\n-->\n`;
}

await mkdir(destination, { recursive: true });
await writeFile(join(destination, 'index.html'), html, 'utf8');
await copyFile(join(root, 'deploy', 'ms_deploy.static.json'), join(destination, 'ms_deploy.json'));
await copyFile(join(root, 'deploy', 'README-static.md'), join(destination, 'README.md'));
await copyFile(join(root, 'deploy', 'THIRD_PARTY_NOTICES.txt'), join(destination, 'THIRD_PARTY_NOTICES.txt'));

const size = (await stat(join(destination, 'index.html'))).size;
console.log(`折光群岛 ${metadata.version} · 单页发布产物`);
console.log(`Static 发布目录：${destination}`);
console.log(`单 HTML：${(size / 1024).toFixed(1)} KiB。已附说明、部署配置及项目与 Three.js MIT 声明。`);
console.log('本命令仅生成本地发布产物，不会自动创建或更新云端创空间。');
