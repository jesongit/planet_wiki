import { isCropQuote } from "../../functions/_lib/catalog.ts";
import type { CropPost, MarketCatalog } from "../../functions/_lib/types.ts";
import type { ComboOption } from "../scripts/market-shared";

// 单字拼音表把「茄」读作 jiā。补充作物读音，保留原有搜索方式。
const initials = new Map([["番茄", "fq"], ["茄子", "qz"]]);

/** 仅取当期完整榜单与作物目录的交集，按目录顺序去重。 */
export function quotedCropOptions(crops: MarketCatalog["crops"]["crops"], posts: CropPost[], period: string) {
  const ids = new Set<number>();
  for (const post of posts) {
    if (post.period !== period) continue;
    for (const entry of post.entries) {
      if (isCropQuote(entry.price)) ids.add(entry.cropId);
    }
  }
  const options = new Map<number, ComboOption>();
  for (const { cropId, name, icon, iconTier } of crops) {
    if (ids.has(cropId)) options.set(cropId, { value: cropId, label: name, icon, iconTier, keywords: initials.get(name) });
  }
  return options;
}
