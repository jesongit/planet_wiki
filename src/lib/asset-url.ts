import { covers, images } from "./optimized-assets.json";

const optimizedImages: Record<string, string | undefined> = images;
const seasonCovers: Record<string, { full: string; small: string } | undefined> = covers;

export function originalAsset(path?: string | null) {
  return path ? "/assets/" + path.replace(/^\/?(?:assets\/)?/, "") : undefined;
}

export function asset(path?: string | null) {
  const url = originalAsset(path);
  return url ? optimizedImages[url] ?? url : undefined;
}

export function seasonCover(path?: string | null) {
  const url = originalAsset(path);
  return url ? seasonCovers[url] : undefined;
}
