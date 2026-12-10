import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { randomId } from "./crypto.ts";
import { HttpError } from "./http.ts";
import { identityKey, planSubmissions, type CropConflict, type ExistingPost, type MarketSubmission } from "./merge.ts";
import type { CropPost, MarketChannel, PeriodInfo, ShopPage, ShopPost } from "./types.ts";

interface ItemRow {
  id: string;
  nick: string;
  star_code: string;
  uid: string;
  created_at: number;
  updated_at: number;
  catalog_id: number;
  price: number | null;
  inside: number;
  item_at: number;
  reports: number;
  likes: number;
}

const ITEM_STATS = `i.updated_at AS item_at,
  (SELECT COUNT(*) FROM market_reports r WHERE r.post_id = p.id AND r.catalog_id = i.catalog_id) AS reports,
  (SELECT COUNT(*) FROM market_likes l WHERE l.post_id = p.id AND l.catalog_id = i.catalog_id) AS likes`;
const ITEM_ROW_COLUMNS = `p.id, p.nick, p.star_code, p.uid, p.created_at, p.updated_at,
  i.catalog_id, i.price, i.inside, ${ITEM_STATS}`;
const PERIOD_ITEMS = `FROM market_posts p JOIN market_items i ON i.post_id = p.id
  WHERE p.channel = ? AND p.period = ?`;

function selectPosts(db: D1Database, channel: MarketChannel, period: string, id?: string): D1PreparedStatement {
  return db.prepare(`
    SELECT ${ITEM_ROW_COLUMNS}
    ${PERIOD_ITEMS} ${id === undefined ? "" : "AND p.id = ?"}
    ORDER BY p.updated_at DESC, p.id DESC, i.catalog_id
  `).bind(channel, period, ...(id === undefined ? [] : [id]));
}

interface ListTotals {
  posts: number;
  items: number;
}

const SHOP_PUBLIC_LIMIT = 10;
const SHOP_PAGE_SIZE = 24;
const SHOP_RANK_ORDER = "likes DESC, reports ASC, item_at DESC, identity ASC";

export async function listRankedPosts(db: D1Database, channel: MarketChannel, period: string, allowedIds?: ReadonlySet<number>) {
  const limit = channel === "crops" ? 20 : SHOP_PUBLIC_LIMIT;
  // 商店白名单覆盖大部分商品。先找当期帖子，再按帖子主键读取条目，避免跨周期逐个商品查找。
  const where = allowedIds ? `FROM market_posts p CROSS JOIN market_items i ON i.post_id = p.id
    WHERE p.channel = ? AND p.period = ? AND +i.catalog_id IN (SELECT value FROM json_each(?))` : PERIOD_ITEMS;
  const params = allowedIds ? [channel, period, JSON.stringify([...allowedIds])] : [channel, period];
  const [ranked, counts] = await db.batch([
    db.prepare(`
      WITH entries AS MATERIALIZED (
        SELECT ${ITEM_ROW_COLUMNS}, p.identity
        ${where}
      ), ranked AS (
        SELECT *, ROW_NUMBER() OVER (
          PARTITION BY catalog_id
          ORDER BY ${channel === "crops" ? "price DESC, " : ""}${SHOP_RANK_ORDER}
        ) AS position
        FROM entries
      )
      SELECT id, nick, star_code, uid, created_at, updated_at, catalog_id, price, inside, item_at, reports, likes
      FROM ranked WHERE position <= ?
      ORDER BY updated_at DESC, id DESC, catalog_id
    `).bind(...params, limit),
    db.prepare(`
      SELECT COUNT(DISTINCT p.id) AS posts, COUNT(DISTINCT i.catalog_id) AS items
      ${where}
    `).bind(...params),
  ]);
  const [totals] = counts.results as ListTotals[];
  return { posts: groupPosts(channel, period, ranked.results as ItemRow[]), totals };
}

type SellerSearchRow = { id: string; nick: string; star_code: string; uid: string; profile_at: number };
type ShopSellerVersion = [id: string, profileAt: number];

/** 先匹配卖家搜索字段。命中的卖家还须进入对应商品的公开榜单。 */
export async function findShopSellers(db: D1Database, period: string, itemIds: number[],
  matches: (nick: string, extra: string, ids: string) => boolean,
): Promise<ShopSellerVersion[]> {
  if (itemIds.length === 0) return [];
  const { results } = await db.prepare(`
    WITH targets AS MATERIALIZED (SELECT value FROM json_each(?))
    SELECT id, nick, star_code, uid, profile_at FROM market_posts p
    WHERE channel = 'shop' AND period = ? AND EXISTS (
      SELECT 1 FROM market_items i WHERE i.post_id = p.id AND +i.catalog_id IN (SELECT value FROM targets)
    )
  `).bind(JSON.stringify(itemIds), period).all<SellerSearchRow>();
  return results.flatMap(({ id, nick, star_code, uid, profile_at }) =>
    matches(nick, "", `${id} ${uid} ${star_code}`) ? [[id, profile_at]] : [],
  );
}

type ShopPageRow = {
  page: number;
  matched_items: number;
  total_items: number;
  total_posts: number;
} & ((ItemRow & { ordinal: number }) | { id: null });

export async function listShopPage(db: D1Database, period: string, page: number, allowedIds: ReadonlySet<number>,
  candidates: [itemId: number, productMatches: boolean][], sellers: ShopSellerVersion[],
): Promise<Omit<ShopPage, keyof PeriodInfo | "now">> {
  // 搜索卖家时，仅对可能命中的商品计算榜单。先排名再检查卖家，避免前十之外的记录影响筛选。
  const sellerSearch = sellers.length > 0 ? `
    matched_sellers AS MATERIALIZED (
      SELECT value ->> 0 AS id, value ->> 1 AS profile_at FROM json_each(?)
    ),
    seller_products AS MATERIALIZED (
      SELECT DISTINCT i.catalog_id FROM matched_sellers seller
      CROSS JOIN market_items i ON i.post_id = seller.id
      WHERE i.catalog_id IN (SELECT catalog_id FROM candidates WHERE product_matches = 0)
    ),
    seller_scores AS MATERIALIZED (
      SELECT p.id, p.identity, p.profile_at, i.catalog_id, ${ITEM_STATS}
      FROM seller_products targets CROSS JOIN market_items i ON i.catalog_id = targets.catalog_id
      CROSS JOIN market_posts p ON p.id = i.post_id
      WHERE p.channel = 'shop' AND p.period = ?
    ),
    seller_ranked AS (
      SELECT id, profile_at, catalog_id,
        ROW_NUMBER() OVER (PARTITION BY catalog_id ORDER BY ${SHOP_RANK_ORDER}) AS position
      FROM seller_scores
    ),
    seller_matches AS (
      SELECT DISTINCT catalog_id FROM seller_ranked r
      JOIN matched_sellers seller ON seller.id = r.id AND seller.profile_at = r.profile_at
      WHERE position <= ${SHOP_PUBLIC_LIMIT}
    ),` : "";

  // 目录顺序先确定商品页，详情查询只从当页商品的索引键读入记录。计数与详情使用同一个 SQLite 快照。
  const { results } = await db.prepare(`
    WITH candidates AS MATERIALIZED (
      SELECT key AS ordinal, value ->> 0 AS catalog_id, value ->> 1 AS product_matches FROM json_each(?)
    ),
    ${sellerSearch}
    totals AS MATERIALIZED (
      SELECT COUNT(DISTINCT p.id) AS total_posts, COUNT(DISTINCT i.catalog_id) AS total_items,
        json_group_array(DISTINCT i.catalog_id) AS available
      FROM market_posts p CROSS JOIN market_items i ON i.post_id = p.id
      WHERE p.channel = 'shop' AND p.period = ? AND +i.catalog_id IN (SELECT value FROM json_each(?))
    ),
    matches AS MATERIALIZED (
      SELECT ordinal, catalog_id FROM candidates
      WHERE catalog_id IN (SELECT value FROM totals, json_each(totals.available))
        AND (product_matches = 1 ${sellerSearch ? "OR catalog_id IN (SELECT catalog_id FROM seller_matches)" : ""})
    ),
    meta AS MATERIALIZED (
      SELECT matched_items, total_items, total_posts,
        MAX(1, MIN(?, (matched_items + ${SHOP_PAGE_SIZE - 1}) / ${SHOP_PAGE_SIZE})) AS page
      FROM totals CROSS JOIN (SELECT COUNT(*) AS matched_items FROM matches)
    ),
    selected AS MATERIALIZED (
      SELECT ordinal, catalog_id FROM matches ORDER BY ordinal
      LIMIT ${SHOP_PAGE_SIZE} OFFSET (SELECT (page - 1) * ${SHOP_PAGE_SIZE} FROM meta)
    ),
    entries AS MATERIALIZED (
      SELECT ${ITEM_ROW_COLUMNS}, p.identity, s.ordinal
      FROM selected s CROSS JOIN market_items i ON i.catalog_id = s.catalog_id
      CROSS JOIN market_posts p ON p.id = i.post_id
      WHERE p.channel = 'shop' AND p.period = ?
    ),
    ranked AS (
      SELECT *, ROW_NUMBER() OVER (PARTITION BY catalog_id ORDER BY ${SHOP_RANK_ORDER}) AS position FROM entries
    )
    SELECT meta.*, ranked.* FROM meta LEFT JOIN ranked ON position <= ${SHOP_PUBLIC_LIMIT}
    ORDER BY updated_at DESC, id DESC, catalog_id
  `).bind(
    JSON.stringify(candidates),
    ...(sellerSearch ? [JSON.stringify(sellers), period] : []),
    period, JSON.stringify([...allowedIds]), page, period,
  ).all<ShopPageRow>();
  const [meta] = results;
  const rows = results.filter((row) => row.id !== null);
  const ordinals = new Map(rows.map(({ ordinal, catalog_id }) => [ordinal, catalog_id]));
  return {
    page: meta.page,
    pageSize: SHOP_PAGE_SIZE,
    matchedItems: meta.matched_items,
    itemIds: [...ordinals.keys()].sort((a, b) => a - b).map((ordinal) => ordinals.get(ordinal)!),
    posts: groupPosts("shop", period, rows),
    totals: { posts: meta.total_posts, items: meta.total_items },
  };
}

export function listPosts(db: D1Database, channel: "crops", period: string, id?: string): Promise<CropPost[]>;
export function listPosts(db: D1Database, channel: "shop", period: string, id?: string): Promise<ShopPost[]>;
export async function listPosts(db: D1Database, channel: MarketChannel, period: string, id?: string): Promise<(CropPost | ShopPost)[]> {
  const { results } = await selectPosts(db, channel, period, id).all<ItemRow>();
  return groupPosts(channel, period, results);
}

function groupPosts(channel: "shop", period: string, rows: ItemRow[]): ShopPost[];
function groupPosts(channel: MarketChannel, period: string, rows: ItemRow[]): (CropPost | ShopPost)[];
function groupPosts(channel: MarketChannel, period: string, rows: ItemRow[]): (CropPost | ShopPost)[] {
  const posts = new Map<string, CropPost | ShopPost>();
  for (const row of rows) {
    let post = posts.get(row.id);
    if (!post) {
      const base = {
        id: row.id, period, profile: { nick: row.nick, starCode: row.star_code, uid: row.uid },
        createdAt: row.created_at, updatedAt: row.updated_at,
      };
      post = channel === "crops" ? { ...base, entries: [] } : { ...base, items: [] };
      posts.set(row.id, post);
    }
    const stats = { updatedAt: row.item_at, reports: row.reports, likes: row.likes };
    if ("entries" in post) post.entries.push({ cropId: row.catalog_id, price: row.price!, ...stats });
    else post.items.push({ itemId: row.catalog_id, ...stats, ...(row.inside === 1 && { inside: true }) });
  }
  return [...posts.values()];
}

// 快照比较与写入处于同一事务，防止并发发布绕过确认或丢失更新。
const NEWER_PERIOD = `SELECT 1 FROM market_posts WHERE channel = ? AND period > ?`;
const SNAPSHOT = `
  SELECT targets.value ->> 0 AS identity,
         json_array(p.id, p.nick, p.star_code, p.uid, p.profile_at, p.created_at, p.updated_at,
           (SELECT json_group_array(json_array(i.catalog_id, i.price, i.updated_at, i.inside) ORDER BY i.catalog_id)
            FROM json_each(targets.value, '$[1]') keys
            CROSS JOIN market_items i ON i.post_id = p.id AND i.catalog_id = keys.value
            WHERE p.id IS NOT NULL)) AS snapshot,
         targets.value ->> 2 AS expected
  FROM json_each(?) targets
  LEFT JOIN market_posts p ON p.channel = ? AND p.period = ? AND p.identity = targets.value ->> 0
`;

type Snapshot = [string | null, string, string, string, number, number, number, [number, number | null, number, number][]];
type Target = [identity: string, catalogIds: number[]];
type MarketPlan = Exclude<ReturnType<typeof planSubmissions>, { conflicts: CropConflict[] }>;

function* chunks<T>(rows: T[], size: number) {
  for (let offset = 0; offset < rows.length; offset += size) yield rows.slice(offset, offset + size);
}

const ITEM_LIMIT = 100;

function pruneItems(db: D1Database, channel: MarketChannel, period: string, catalogIds: Set<number>): D1PreparedStatement[] {
  const keys = JSON.stringify([...catalogIds]);
  const lookupByCatalog = catalogIds.size <= 10;
  const source = lookupByCatalog
    ? `FROM targets t CROSS JOIN market_items i ON i.catalog_id = t.value
       CROSS JOIN market_posts p ON p.id = i.post_id`
    : `FROM market_posts p CROSS JOIN market_items i ON i.post_id = p.id`;
  // 大批量只枚举每条发布已有的条目。+ 阻止 SQLite 将 IN 转为逐个物品的索引探查。
  const catalogFilter = lookupByCatalog ? "" : "AND +i.catalog_id IN (SELECT value FROM targets)";
  return [
    db.prepare(`
      WITH targets AS (SELECT value FROM json_each(?)), candidates AS MATERIALIZED (
        SELECT i.post_id, i.catalog_id, i.price, i.updated_at, p.identity
        ${source}
        WHERE p.channel = ? AND p.period = ? ${catalogFilter}
      ), overflowing AS (
        SELECT catalog_id FROM candidates GROUP BY catalog_id HAVING COUNT(*) > ?
      ), scores AS MATERIALIZED (
        SELECT c.*,
          (SELECT COUNT(*) FROM market_likes l WHERE l.post_id = c.post_id AND l.catalog_id = c.catalog_id) AS likes,
          (SELECT COUNT(*) FROM market_reports r WHERE r.post_id = c.post_id AND r.catalog_id = c.catalog_id) AS reports
        FROM candidates c WHERE c.catalog_id IN (SELECT catalog_id FROM overflowing)
      ), ranked AS (
        SELECT post_id, catalog_id, ROW_NUMBER() OVER (
          PARTITION BY catalog_id
          ORDER BY ${channel === "crops" ? "price DESC," : ""} likes DESC, reports ASC, updated_at DESC, identity ASC
        ) AS position
        FROM scores
      )
      DELETE FROM market_items
      WHERE (post_id, catalog_id) IN (SELECT post_id, catalog_id FROM ranked WHERE position > ?)
    `).bind(keys, channel, period, ITEM_LIMIT, ITEM_LIMIT),
    // 点赞随条目级联删除。举报只引用发布，需要按失去条目的键单独清理。
    db.prepare(`
      DELETE FROM market_reports
      WHERE post_id IN (SELECT id FROM market_posts WHERE channel = ? AND period = ?)
        AND catalog_id IN (SELECT value FROM json_each(?))
        AND NOT EXISTS (SELECT 1 FROM market_items i
                        WHERE i.post_id = market_reports.post_id AND i.catalog_id = market_reports.catalog_id)
    `).bind(channel, period, keys),
    db.prepare(`
      DELETE FROM market_posts
      WHERE channel = ? AND period = ? AND NOT EXISTS (SELECT 1 FROM market_items i WHERE i.post_id = market_posts.id)
    `).bind(channel, period),
  ];
}

export async function writeSubmissions(
  db: D1Database,
  channel: MarketChannel,
  period: string,
  submissions: (MarketSubmission | null)[],
  mode: "interactive" | "confirmed" | "batch",
): Promise<{ counts: MarketPlan["stats"]; postId?: string; post?: CropPost | ShopPost } | { conflicts: CropConflict[] }> {
  const idsByIdentity = new Map<string, Set<number>>();
  for (const submission of submissions) {
    if (!submission) continue;
    const identity = identityKey(submission.profile);
    const ids = idsByIdentity.get(identity) ?? new Set<number>();
    for (const item of submission.items) ids.add(item.catalogId);
    idsByIdentity.set(identity, ids);
  }
  const targets: Target[] = [...idsByIdentity].map(([identity, ids]) => [identity, [...ids]]);
  if (!targets.length) return { counts: { inserted: 0, merged: 0, skipped: 0, invalid: submissions.length } };
  const catalogIds = new Set(targets.flatMap(([, ids]) => ids));

  for (let attempt = 0; attempt < 3; attempt++) {
    const snapshot = await db.prepare(`SELECT identity, snapshot, EXISTS (${NEWER_PERIOD}) AS newer FROM (${SNAPSHOT})`)
      .bind(channel, period, JSON.stringify(targets), channel, period).all<{ identity: string; snapshot: string; newer: number }>();
    if (snapshot.results[0]?.newer) throw new HttpError(409, "PERIOD_CHANGED", "频道已切换周期，请重新提交");
    const versions = new Map(snapshot.results.map((row) => [row.identity, row.snapshot]));
    const existing: ExistingPost[] = [];
    const newIds = new Map<string, string>();
    for (const [identity, version] of versions) {
      const [id, nick, starCode, uid, profileAt, createdAt, updatedAt, rows] = JSON.parse(version) as Snapshot;
      if (!id) {
        newIds.set(identity, randomId());
        continue;
      }
      const items = new Map(rows.map(([catalogId, price, updatedAt, inside]) => [catalogId, { catalogId, price, updatedAt, inside: inside === 1 }]));
      existing.push({ identity, id, post: { profile: { nick, starCode, uid }, profileAt, createdAt, updatedAt }, items });
    }
    const planned = planSubmissions(channel, submissions, existing, newIds, mode);
    if ("conflicts" in planned) return planned;

    const statements: D1PreparedStatement[] = [];
    for (const group of chunks(targets, 100)) {
      const expected = group.map(([identity, ids]) => [identity, ids, versions.get(identity)]);
      // 快照与对应目标一并传入，事务内核对一次。快照或周期变化时回滚。
      statements.push(db.prepare(`
        SELECT CASE WHEN EXISTS (${NEWER_PERIOD}) OR EXISTS (
          SELECT 1 FROM (${SNAPSHOT}) WHERE snapshot IS NOT expected
        ) THEN abs(-9223372036854775808) ELSE 0 END
      `).bind(channel, period, JSON.stringify(expected), channel, period));
    }
    const postRows = planned.postsToUpsert.map(({ identity, id, post }) => [
      id, identity, post.profile.nick, post.profile.starCode, post.profile.uid, post.profileAt, post.createdAt, post.updatedAt,
    ]);
    for (const group of chunks(postRows, 500)) {
      statements.push(db.prepare(`
        INSERT INTO market_posts (channel, period, id, identity, nick, star_code, uid, profile_at, created_at, updated_at)
        SELECT ?, ?, value ->> 0, value ->> 1, value ->> 2, value ->> 3, value ->> 4, value ->> 5, value ->> 6, value ->> 7
        FROM json_each(?) WHERE 1
        ON CONFLICT(id) DO UPDATE SET nick = excluded.nick, star_code = excluded.star_code, uid = excluded.uid,
          profile_at = excluded.profile_at, updated_at = excluded.updated_at
      `).bind(channel, period, JSON.stringify(group)));
    }
    const itemRows = planned.itemsToUpsert.map(({ postId, catalogId, price, updatedAt, inside }) => [
      `${postId}:${catalogId}`, postId, catalogId, price, updatedAt, Number(inside === true),
    ]);
    for (const group of chunks(itemRows, 5000)) {
      statements.push(db.prepare(`
        INSERT INTO market_items (id, post_id, catalog_id, price, updated_at, inside)
        SELECT value ->> 0, value ->> 1, value ->> 2, value ->> 3, value ->> 4, value ->> 5 FROM json_each(?) WHERE 1
        ON CONFLICT(post_id, catalog_id) DO UPDATE SET price = excluded.price, updated_at = excluded.updated_at, inside = excluded.inside
      `).bind(JSON.stringify(group)));
    }
    if (catalogIds.size) statements.push(...pruneItems(db, channel, period, catalogIds));
    statements.push(db.prepare(`DELETE FROM market_posts WHERE channel = ? AND period <> ?`).bind(channel, period));
    const publishedId = mode === "batch" ? undefined : planned.postId;
    if (publishedId !== undefined) statements.push(selectPosts(db, channel, period, publishedId));
    try {
      const results = await db.batch<ItemRow>(statements);
      // 导入统计沿用合并输入的计数。
      if (publishedId === undefined) return { counts: planned.stats };
      const [post] = groupPosts(channel, period, results[results.length - 1].results);
      const retained = post && ("entries" in post ? post.entries : post.items)
        .some((item) => catalogIds.has("cropId" in item ? item.cropId : item.itemId));
      if (!retained) throw new HttpError(409, "OUTSIDE_TOP_LIMIT", `每种物品最多保留前 ${ITEM_LIMIT} 条，本次发布未进入榜单`);
      return { counts: planned.stats, postId: post.id, post };
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes("integer overflow")) throw error;
    }
  }
  throw new HttpError(503, "MARKET_BUSY", "频道正在处理其他发布，请稍后再试");
}

interface ReactionTarget {
  postId: string;
  catalogId: number;
  ipHash: string;
  now: number;
  cropPeriod: string;
  shopPeriod: string;
}

/** 只接受当前周期的现有条目，反应状态和计数共用一个事务。 */
export async function setReaction(
  db: D1Database,
  kind: "report" | "like",
  { postId, catalogId, ipHash, now, cropPeriod, shopPeriod }: ReactionTarget,
  active = true,
): Promise<{ count: number; active: boolean } | null> {
  const table = kind === "report" ? "market_reports" : "market_likes";
  const target = `SELECT p.channel, p.period FROM market_posts p JOIN market_items i ON i.post_id = p.id
                  WHERE p.id = ? AND i.catalog_id = ? AND p.period = CASE p.channel WHEN 'crops' THEN ? ELSE ? END`;
  const targetParams = [postId, catalogId, cropPeriod, shopPeriod];
  const write = active
    ? db.prepare(`INSERT INTO ${table} (post_id, catalog_id, ip_hash, created_at)
                  SELECT ?, ?, ?, ? FROM (${target}) WHERE 1
                  ON CONFLICT(post_id, catalog_id, ip_hash) DO NOTHING`)
        .bind(postId, catalogId, ipHash, now, ...targetParams)
    : db.prepare(`DELETE FROM ${table} WHERE post_id = ? AND catalog_id = ? AND ip_hash = ? AND EXISTS (${target})`)
        .bind(postId, catalogId, ipHash, ...targetParams);
  const queries = [
    write,
    db.prepare(`SELECT stats.* FROM (${target}) CROSS JOIN (
                  SELECT COUNT(*) AS count, COUNT(CASE WHEN ip_hash = ? THEN 1 END) AS active
                  FROM ${table} WHERE post_id = ? AND catalog_id = ?
                ) stats`).bind(...targetParams, ipHash, postId, catalogId),
  ];
  if (active && kind === "report") {
    queries.push(db.prepare(`DELETE FROM market_posts WHERE (channel, period) IN (
                  SELECT p.channel, p.period FROM market_posts p JOIN (${target}) t ON p.channel = t.channel AND p.period <> t.period
                )`).bind(...targetParams));
  }
  const [, counter] = await db.batch<{ count: number; active: number }>(queries);
  const row = counter.results[0];
  return row ? { count: row.count, active: Boolean(row.active) } : null;
}
