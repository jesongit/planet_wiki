import optimizedAssets from "../../../../src/lib/optimized-assets.json" with { type: "json" };
import { ASSET_BASE } from "../config/env.ts";

const optimizedImages: Record<string, string | undefined> = optimizedAssets.images;

export function assetPath(path: string) {
  const url = "/assets/" + path.replace(/^\/?(?:assets\/)?/, "");
  return optimizedImages[url] ?? url;
}

export function asset(path: string) {
  let base = "";
  // #ifndef H5
  base = ASSET_BASE;
  // #endif
  return base + assetPath(path);
}
