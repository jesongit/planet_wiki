import { searchQuery } from "../../src/scripts/search-query.ts";
import { PERSONAL_SHOP_SHELF } from "./catalog.ts";
import { findShopSellers, listShopPage } from "./db.ts";
import { shopPageCacheKey } from "./list-cache.ts";
import { shopPeriod } from "./period.ts";
import { prepareRead, requireCatalog } from "./pipeline.ts";
import type { MarketContext, PeriodInfo, ShopPage } from "./types.ts";

type PageData = Omit<ShopPage, keyof PeriodInfo | "now">;
type CachedPage = { data: PageData; expiresAt: number };
const CACHE_SECONDS = 60;

export async function readShopPage(ctx: MarketContext, params: URLSearchParams): Promise<ShopPage> {
  const requestedPage = params.get("page") ?? "";
  const page = /^\d+$/.test(requestedPage) ? Math.max(1, Math.min(Number(requestedPage), Number.MAX_SAFE_INTEGER)) : 1;
  const shelf = params.get("shelf") ?? "";
  const seed = params.get("seed");
  const query = searchQuery(seed === null ? params.get("q") ?? "" : "", new Map());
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
    let data: PageData;
    if (hit && hit.expiresAt > Date.now()) {
      data = hit.data;
    } else {
      const [db, { catalog, itemIds }] = await Promise.all([prepareRead(ctx), requireCatalog(ctx)]);
      const candidates: [itemId: number, productMatches: boolean][] = [];
      const sellerCandidates: number[] = [];
      for (const item of catalog.shop.items) {
        if (!itemIds.has(item.itemId) || (seed !== null && item.itemId !== Number(seed))) continue;
        if (shelf && (shelf === PERSONAL_SHOP_SHELF || !item.tabs.includes(shelf))) continue;
        const productMatches = !query.text || query.matches(item.name, "", item.itemId);
        candidates.push([item.itemId, productMatches]);
        if (!productMatches) sellerCandidates.push(item.itemId);
      }
      const sellers = await findShopSellers(db, current.period, sellerCandidates, query.matches);
      data = await listShopPage(db, current.period, page, itemIds, candidates, sellers);
      const expiresAt = Math.min(resetAt, startedAt + CACHE_SECONDS * 1000);
      if (cache && expiresAt > Date.now()) {
        const value = JSON.stringify({ data, expiresAt });
        ctx.waitUntil(cache.put(key, value, { expirationTtl: CACHE_SECONDS }).catch((error) => {
          console.warn("[market] shop page KV write failed", error);
        }));
      }
    }
    const now = Date.now();
    if (now < resetAt) return { now: new Date(now).toISOString(), ...current, ...data };
  }
}
