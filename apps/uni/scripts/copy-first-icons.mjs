import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { remoteSetCovers } from '../src/shared/first-icon-covers.ts';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import paths from '../first-icons/paths.json' with { type: 'json' };

// 构建阶段只读取预制输入，按清单复制，避免混入旧文件或原图。
export function copyFirstIcons(outDir, platform = 'h5') {
  const target = join(outDir instanceof URL ? fileURLToPath(outDir) : outDir, 'first-icons');
  const weixin = platform === 'mp-weixin';
  if (!paths.length || new Set(paths).size !== paths.length) throw new Error('首屏图标清单为空或重复');
  let total = 0;
  const files = paths.flatMap((path, index) => {
    if (weixin && remoteSetCovers.has(path)) return [];
    const name = `${index}${path.endsWith('.png') ? '.png' : ''}.webp`;
    const bytes = readFileSync(new URL(`../first-icons/public/assets/${name}`, import.meta.url));
    if (bytes.length > 512 * 1024 || bytes.toString('ascii', 0, 4) !== 'RIFF' ||
        bytes.toString('ascii', 8, 12) !== 'WEBP' || bytes.readUInt32LE(4) + 8 !== bytes.length) {
      throw new Error(`首屏图标无效或超过 512 KiB：${name}`);
    }
    total += bytes.length;
    return { name, bytes };
  });
  if (total > 580 * 1024) throw new Error('首屏图标超过 580 KiB');
  mkdirSync(target, { recursive: true });
  for (const { name, bytes } of files) writeFileSync(join(target, name), bytes);
  console.log(`${weixin ? '微信' : 'H5'}首屏图标 ${files.length} 张，${(total / 1024).toFixed(1)} KiB`);
}
