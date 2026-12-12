import { ASSET_BASE, DATA_BASE } from "../config/env.ts";

let icons = new Map<string, string>();

// 仅由刚从线上取得的清单初始化。缓存清单不能证明本次部署仍含缩略图。
export function initThumbnails(manifest: { hash: string; thumbnails?: unknown } | null) {
  icons = new Map();
  if (!manifest || ASSET_BASE !== DATA_BASE) return;
  const data = manifest.thumbnails as { hash?: unknown; icons?: unknown } | undefined;
  if (!/^[a-f0-9]{10}$/.test(manifest.hash) || data?.hash !== manifest.hash ||
      !data.icons || typeof data.icons !== "object") return;
  const entries = Object.entries(data.icons);
  if (entries.length > 128) return;
  for (const [key, id] of entries) {
    if (typeof id !== "string" || !/^[a-f0-9]{24}$/.test(id)) continue;
    const path = /^s\d+$/.test(key) ? `/assets/standalone/${key.slice(1)}.png`
      : /^o[a-f0-9]{24}$/.test(key) ? `/assets/wiki/optimized/${key.slice(1)}.webp` : "";
    if (path) icons.set(ASSET_BASE + path, ASSET_BASE + `/thumbnails/${id}.webp`);
  }
}

// 仅在小图标组件中调用，详情、预览、分享等保留原始 URL。
export function thumbnailFor(src: string): string {
  return icons.get(src) ?? src;
}
