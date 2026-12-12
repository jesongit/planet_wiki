import paths from '../../first-icons/paths.json' with { type: 'json' };
import { ASSET_BASE } from '../config/env.ts';

// 只匹配本应用资产的完整 URL，外部图片及带版本参数的请求保留原地址。
const localIcons = new Map(paths.map((path, index) => [ASSET_BASE + path,
  `/first-icons/${index}${path.endsWith('.png') ? '.png' : ''}.webp`]));

export function firstIconFor(src: string) {
  return localIcons.get(src);
}
