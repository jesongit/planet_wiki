import { D1Market, type MarketStore } from './market-d1.ts';
import { nameSearchQuery } from "../../src/scripts/search-query.ts";
import { isCropQuote, PERSONAL_SHOP_SHELF, type CatalogIndex } from "./catalog.ts";
import { randomId } from "./crypto.ts";
import { marketView } from "./market-edge.ts";
import { HttpError } from "./http.ts";
import { authorizeMarketWrite, playerPrefix, readPlayerValues, readSnapshot, requireMarketKV } from "./market-kv.ts";
import { identityKey, mergePost, type ExistingPost, type MarketItem, type MarketSubmission } from "./merge.ts";
import { cropPeriod, shopPeriod } from "./period.ts";
import { requireCatalog } from "./pipeline.ts";
import type { CropPost, MarketChannel, MarketContext, PeriodInfo, ShopPost } from "./types.ts";

type Post = CropPost | ShopPost;
type PlayerChange = Post & { changeId: string };
type Snapshot = { posts: Post[]; totals: { posts: number; items: number } };
const retainedLimit = 100;
const pageSize = 24;
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;

export async function prepareKvRankedWrite(ctx: MarketContext) {
  const kv = await authorizeMarketWrite(ctx);
  return { kv, catalog: await requireCatalog(ctx) };
}

// 每次玩家发布只记录本次变动的条目。按身份和条目时间合并，避免旧快照回写其他商品。
async function loadRanked(kv: MarketStore, channel: MarketChannel, period: string, catalog: CatalogIndex) {
  const [snapshot, players] = await Promise.all([
    readSnapshot<Snapshot>(kv, channel, period),
    readPlayerValues<PlayerChange>(kv, channel, period),
  ]);
  const states = new Map<string, ExistingPost & { items: Map<number, MarketItem> }>();
  function add(post: Post) {
    if (post.period !== period || (channel === "crops") !== ("entries" in post)) return;
    const identity = identityKey(post.profile);
    let current = states.get(identity);
    if (!current) {
      current = { id: post.id, identity, items: new Map(), post: {
        profile: post.profile, profileAt: post.updatedAt, createdAt: post.createdAt, updatedAt: post.updatedAt,
      } };
      states.set(identity, current);
    }
    const meta = current.post;
    meta.createdAt = Math.min(meta.createdAt, post.createdAt);
    if (post.updatedAt >= meta.updatedAt) {
      meta.updatedAt = meta.profileAt = post.updatedAt;
      meta.profile = post.profile;
    }
    for (const entry of "entries" in post ? post.entries : post.items) {
      const catalogId = "cropId" in entry ? entry.cropId : entry.itemId;
      if (!(channel === "crops" ? catalog.cropIds : catalog.itemIds).has(catalogId)) continue;
      const previous = current.items.get(catalogId);
      if (previous && previous.updatedAt > entry.updatedAt) continue;
      current.items.set(catalogId, { catalogId, updatedAt: entry.updatedAt, price: "price" in entry ? entry.price : null,
        inside: "inside" in entry && entry.inside === true });
    }
  }
  snapshot?.posts.forEach(add);
  // 同毫秒保持 readPlayerValues 的事件顺序，让 D1 的新投稿覆盖同时间的旧 KV 值。
  players.sort((a, b) => a.updatedAt - b.updatedAt).forEach(add);
  return { states, snapshot };
}

type Owner = ExistingPost;
type Ranked = { owner: Owner; item: MarketItem };
function rank(owners: Iterable<Owner>) {
  const byItem = new Map<number, Ranked[]>();
  for (const owner of owners) {
    for (const item of owner.items.values()) {
      let rows = byItem.get(item.catalogId);
      if (!rows) byItem.set(item.catalogId, rows = []);
      rows.push({ owner, item });
    }
  }
  const retained = new Set<string>();
  for (const rows of byItem.values()) {
    rows.sort((a, b) => (b.item.price ?? 0) - (a.item.price ?? 0) || b.item.updatedAt - a.item.updatedAt ||
      compare(a.owner.identity, b.owner.identity));
    if (rows.length > retainedLimit) rows.length = retainedLimit;
    for (const { owner } of rows) retained.add(owner.identity);
  }
  return { byItem, retained };
}

function toPost(channel: MarketChannel, period: string, owner: Owner, items: MarketItem[]): Post {
  const { profile, updatedAt, createdAt } = owner.post;
  const base = { id: owner.id, period, profile, updatedAt, createdAt };
  items.sort((a, b) => a.catalogId - b.catalogId);
  if (channel === "crops") return { ...base, entries: items.map(item => ({
    cropId: item.catalogId, price: item.price!, updatedAt: item.updatedAt,
  })) };
  // 已发布的微信客户端仍校验这两个数字字段。仅兼容旧版商店响应，不参与排名。
  return { ...base, items: items.map(item => ({
    itemId: item.catalogId, updatedAt: item.updatedAt, reports: 0, likes: 0, ...(item.inside && { inside: true }),
  })) };
}

function shopPage(params: URLSearchParams, catalog: CatalogIndex, available: Set<number>) {
  const requested = params.get("page") ?? "";
  const shelf = params.get("shelf");
  const seed = params.get("seed");
  const query = nameSearchQuery(seed === null ? params.get("q") ?? "" : "");
  const matches = catalog.catalog.shop.items.filter(item => available.has(item.itemId) &&
    (seed === null || item.itemId === Number(seed)) &&
    (!shelf || (shelf !== PERSONAL_SHOP_SHELF && item.tabs.includes(shelf))) &&
    (!query.text || query.matches(item.name)));
  const page = /^\d+$/.test(requested) ? Math.max(1, Math.min(Number(requested), Math.ceil(matches.length / pageSize))) : 1;
  const itemIds = matches.slice((page - 1) * pageSize, page * pageSize).map(item => item.itemId);
  return { page, pageSize, itemIds, matchedItems: matches.length };
}

export async function readKvRanked(ctx: MarketContext, channel: MarketChannel) {
  const kv = requireMarketKV(ctx);
  const catalog = await requireCatalog(ctx);
  const params = new URL(ctx.request.url).searchParams;
  const publicLimit = channel === "crops" ? 20 : 10;
  for (;;) {
    const current = channel === "crops" ? cropPeriod(Date.now()) : shopPeriod(Date.now());
    const view = await marketView(ctx, channel, current.period, async () => {
      const { states, snapshot } = await loadRanked(kv, channel, current.period, catalog);
      const { byItem, retained } = rank(states.values());
      const groups = new Map<Owner, MarketItem[]>();
      for (const rows of byItem.values()) {
        for (const { owner, item } of rows.slice(0, publicLimit)) {
          let items = groups.get(owner);
          if (!items) groups.set(owner, items = []);
          items.push(item);
        }
      }
      const posts = [...groups].map(([owner, items]) => toPost(channel, current.period, owner, items))
        .sort((a, b) => b.updatedAt - a.updatedAt || compare(b.id, a.id));
      const hidden = snapshot ? Math.max(0, snapshot.totals.posts - snapshot.posts.length) : 0;
      return { posts, available: [...byItem.keys()], totals: { posts: retained.size + hidden, items: byItem.size } };
    });
    const page = channel === 'shop' && params.get('view') === 'page'
      ? shopPage(params, catalog, new Set(view.available)) : undefined;
    let posts = view.posts;
    if (page) {
      const order = new Map(page.itemIds.map((id, i) => [id, i]));
      posts = (posts as ShopPost[]).flatMap(post => {
        const items = post.items.filter(item => order.has(item.itemId))
          .sort((a, b) => order.get(a.itemId)! - order.get(b.itemId)!);
        return items.length ? [{ ...post, items }] : [];
      });
    }
    const now = Date.now();
    if (now >= Date.parse(current.resetAt)) continue;
    return { ...current, ...page, now: new Date(now).toISOString(), posts, totals: view.totals };
  }
}

export async function writeKvRanked(kv: MarketStore, catalog: CatalogIndex, channel: MarketChannel,
  current: PeriodInfo, submission: MarketSubmission, mode: "interactive" | "confirmed", source: "manual" | "world" = "manual") {
  const { period } = current;
  const resetAt = Date.parse(current.resetAt);
  const { states } = await loadRanked(kv, channel, period, catalog);
  const identity = identityKey(submission.profile);
  const previous = states.get(identity);
  const at = Math.max(submission.at, (previous?.post.updatedAt ?? 0) + 1);
  const ensureOpen = () => {
    if (Math.max(at, Date.now()) >= resetAt) throw new HttpError(409, "PERIOD_CHANGED", "频道已切换周期，请重新提交");
  };
  ensureOpen();
  // 手动发布和确认替换都以合并前的当期行情为准。世界行情和同步快照可以提供首报。
  if (channel === "crops" && source === "manual") {
    const available = new Set<number>();
    for (const owner of states.values()) {
      for (const item of owner.items.values()) {
        if (isCropQuote(item.price)) available.add(item.catalogId);
      }
    }
    const missing = submission.items.find(item => !available.has(item.catalogId));
    if (missing) {
      const name = catalog.catalog.crops.crops.find(crop => crop.cropId === missing.catalogId)?.name ?? "该作物";
      throw new HttpError(409, "CROP_UNAVAILABLE", `本时段暂无「${name}」的报价，请刷新后重新选择`);
    }
  }
  const merged = mergePost(channel, { ...submission, at }, previous ?? null, mode);
  if ("conflicts" in merged) return merged;
  const items = new Map(previous?.items);
  for (const item of merged.items) items.set(item.catalogId, item);
  const owner = { id: previous?.id ?? randomId(), identity, items, post: merged.post };
  states.set(identity, owner);
  const { byItem } = rank(states.values());
  const retained = [...items.values()].filter(item => byItem.get(item.catalogId)?.some(row => row.owner === owner));
  const targets = new Set(submission.items.map(item => item.catalogId));
  if (!retained.some(item => targets.has(item.catalogId))) {
    throw new HttpError(409, "OUTSIDE_TOP_LIMIT", `每种物品最多保留前 ${retainedLimit} 条，本次发布未进入榜单`);
  }
  const changes = merged.items.filter(item => retained.includes(item));
  if (changes.length) {
    ensureOpen();
    const change: PlayerChange = { ...toPost(channel, period, owner, changes), changeId: randomId() };
    const text = JSON.stringify(change);
    const bucket = playerPrefix(channel, period);
    if (kv instanceof D1Market) await kv.append(bucket, change.changeId, text, resetAt + 120000);
    else await kv.put(bucket + change.changeId, text, { expiration: Math.ceil(resetAt / 1000) + 120,
      metadata: new TextEncoder().encode(text).byteLength <= 960 ? change : undefined });
  }
  return { post: toPost(channel, period, owner, retained) };
}
