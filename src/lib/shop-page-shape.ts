import type { PeriodInfo, ShopPage } from "../../functions/_lib/types.ts";

export type ShopPageData = Omit<ShopPage, keyof PeriodInfo | "now">;

export function isShopPageData(value: unknown): value is ShopPageData {
  if (!value || typeof value !== "object") return false;
  const page = value as Partial<ShopPageData>;
  return Number.isSafeInteger(page.page) && Number.isSafeInteger(page.pageSize)
    && Number.isSafeInteger(page.matchedItems)
    && Array.isArray(page.itemIds) && page.itemIds.every(Number.isSafeInteger)
    && Array.isArray(page.posts) && page.posts.every(post => Array.isArray(post?.items))
    && Number.isSafeInteger(page.totals?.posts) && Number.isSafeInteger(page.totals?.items);
}

export function isShopPage(value: unknown): value is ShopPage {
  if (!isShopPageData(value)) return false;
  const { now, period, resetAt } = value as Partial<ShopPage>;
  return typeof now === "string" && Number.isFinite(Date.parse(now))
    && typeof period === "string" && typeof resetAt === "string" && Number.isFinite(Date.parse(resetAt));
}
