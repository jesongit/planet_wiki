import optimizedAssets from "../../../../src/lib/optimized-assets.json" with { type: "json" };
import { ASSET_BASE, DATA_BASE } from "../config/env.ts";
import { releaseImage } from './runtime-release.ts';

const optimizedImages: Record<string, string | undefined> = optimizedAssets.images;

export function assetPath(path: string) {
  if (releaseImage.test(path)) return path;
  const url = "/assets/" + path.replace(/^\/?(?:assets\/)?/, "");
  // H5 发布阶段会把脚本内的 PNG 映射键改为 .png.webp，版本化 JSON 仍保留原路径。
  return optimizedImages[url] ?? (url.endsWith('.png') ? optimizedImages[url + '.webp'] : undefined) ?? url;
}

export function asset(path: string) {
  let base = "";
  // #ifndef H5
  base = ASSET_BASE;
  // #endif
  const url = assetPath(path);
  return (url.startsWith('/data/') ? DATA_BASE : base) + url;
}
