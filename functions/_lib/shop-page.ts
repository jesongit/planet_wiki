import { isShopPageData, type ShopPageData } from "../../src/lib/shop-page-shape.ts";
import { nameSearchQuery } from "../../src/scripts/search-query.ts";
import { PERSONAL_SHOP_SHELF } from "./catalog.ts";
import { listShopPage } from "./db.ts";
import { shopPageCacheKey } from "./list-cache.ts";
import { shopPeriod } from "./period.ts";
import { prepareRead, requireCatalog } from "./pipeline.ts";
import type { MarketContext, ShopPage } from "./types.ts";

type CachedPage = { data: unknown; expiresAt: number };
const CACHE_SECONDS = 60;

export async function readShopPage(ctx: MarketContext, params: URLSearchParams): Promise<ShopPage> {
  const requestedPage = params.get("page") ?? "";
  const page = /^\d+$/.test(requestedPage) ? Math.max(1, Math.min(Number(requestedPage), Number.MAX_SAFE_INTEGER)) : 1;
  const shelf = params.get("shelf") ?? "";
  const seed = params.get("seed");
  const query = nameSearchQuery(seed === null ? params.get("q") ?? "" : "");
  const cache = page === 1 && !shelf && seed === null && !query.text && params.get("fresh") !== "1" ? ctx.env.KV : undefined;

  for (;;) {
    const startedAt = Date.now();
    const current = shopPeriod(startedAt);
    const resetAt = Date.parse(current.resetAt);
    const key = shopPageCacheKey(current.period);
    const hit = await cache?.get<CachedPage>(key, "json").catch((error) => {
      console.warn("[market] shop page KV read failed", error);
      return null;
    });
    let data: ShopPageData;
    if (hit && Number.isSafeInteger(hit.expiresAt) && hit.expiresAt > Date.now() && isShopPageData(hit.data, current.period) && hit.data.page === 1) {
      data = hit.data;
    } else {
      const [db, { catalog, itemIds }] = await Promise.all([prepareRead(ctx), requireCatalog(ctx)]);
      const candidates: number[] = [];
      for (const item of catalog.shop.items) {
        if (!itemIds.has(item.itemId) || (seed !== null && item.itemId !== Number(seed))) continue;
        if (shelf && (shelf === PERSONAL_SHOP_SHELF || !item.tabs.includes(shelf))) continue;
        if (!query.text || query.matches(item.name)) candidates.push(item.itemId);
      }
      data = await listShopPage(db, current.period, page, itemIds, candidates);
      const expiresAt = Math.min(resetAt, startedAt + CACHE_SECONDS * 1000);
      if (cache && expiresAt > Date.now()) {
        const value = JSON.stringify({ data, expiresAt });
        ctx.waitUntil(cache.put(key, value, { expirationTtl: CACHE_SECONDS }).catch((error) => {
          console.warn("[market] shop page KV write failed", error);
        }));
      }
    }
    const now = Date.now();
    if (now < resetAt) return { ...data, ...current, now: new Date(now).toISOString() };
  }
}
