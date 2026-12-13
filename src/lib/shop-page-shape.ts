import type { PeriodInfo, ShopPage, ShopPost } from "../../functions/_lib/types.ts";

export type ShopPageData = Omit<ShopPage, keyof PeriodInfo | "now">;

const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const positive = (value: unknown): value is number => count(value) && value > 0;
const nonempty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

function validPost(post: ShopPost, period?: string) {
  return nonempty(post?.id) && nonempty(post.period) && (period === undefined || post.period === period)
    && count(post.createdAt) && count(post.updatedAt)
    && typeof post.profile?.nick === 'string' && typeof post.profile.starCode === 'string' && typeof post.profile.uid === 'string'
    && Array.isArray(post.items) && post.items.length > 0 && post.items.every(item =>
      positive(item?.itemId) && count(item.updatedAt) && count(item.likes) && count(item.reports)
      && (item.inside === undefined || typeof item.inside === 'boolean'));
}

export function isShopPageData(value: unknown, period?: string): value is ShopPageData {
  if (!value || typeof value !== 'object') return false;
  const page = value as Partial<ShopPageData>;
  return positive(page.page) && positive(page.pageSize) && count(page.matchedItems)
    && Array.isArray(page.itemIds) && page.itemIds.length <= page.pageSize && page.itemIds.every(positive)
    && Array.isArray(page.posts) && page.posts.every(post => validPost(post, period))
    && count(page.totals?.posts) && count(page.totals?.items);
}

export function isShopPage(value: unknown): value is ShopPage {
  if (!value || typeof value !== 'object') return false;
  const { now, period, resetAt } = value as Partial<ShopPage>;
  return typeof now === 'string' && Number.isFinite(Date.parse(now))
    && typeof resetAt === 'string' && Number.isFinite(Date.parse(resetAt))
    && nonempty(period) && isShopPageData(value, period);
}
