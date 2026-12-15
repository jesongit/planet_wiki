import paths from '../../first-icons/paths.json' with { type: 'json' };
import { ASSET_BASE } from '../config/env.ts';
// #ifdef MP-WEIXIN
import { remoteSetCovers } from './first-icon-covers.ts';
// #endif

// 只匹配本应用资产的完整 URL，外部图片及带版本参数的请求保留原地址。
const localIcons = new Map(paths.map((path, index) => [ASSET_BASE + path,
  `/first-icons/${index}${path.endsWith('.png') ? '.png' : ''}.webp`]));

// #ifdef MP-WEIXIN
// 保留原始编号。未命中的封面由 bindImage 在进入视口时向图片缓存请求原图。
for (const path of remoteSetCovers) localIcons.delete(ASSET_BASE + path);
// #endif

export function firstIconFor(src: string) {
  return localIcons.get(src);
}
