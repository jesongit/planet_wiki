// node scripts/market-cost.mjs > market-cost.json  (local Miniflare D1, in-memory KV spy)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readShopPage } from '../functions/_lib/shop-page.ts';
import { shopPeriod } from '../functions/_lib/period.ts';
import { ensureSchema } from '../functions/_lib/schema.ts';
import { ensureConsignmentSchema } from '../functions/_lib/consignment-schema.ts';
import { readSoldOutIds, markConsignmentSoldOut } from '../functions/_lib/consignment-sold-out.ts';
import { checkRateLimit, RATE_LIMIT_WINDOW_MS } from '../functions/_lib/http.ts';

const require = createRequire(import.meta.url);
const { Miniflare, convertV4MiniflareOptions } = require(require.resolve('miniflare', { paths: [require.resolve('wrangler')] }));
const mf = new Miniflare(convertV4MiniflareOptions({ modules: true, script: 'export default { fetch() { return new Response() } }', d1Databases: ['DB'] }));
try {
  const db = await mf.getD1Database('DB');
  await ensureSchema(db);
  await ensureConsignmentSchema(db);
  const period = shopPeriod(Date.now());
  const plans = {}, measurements = {};
  let sample;
  function start(name) {
    sample = measurements[name] = { statements: 0, rows_read: 0, rows_written: 0, list: 0, get: 0, put: 0 };
  }
  function prepare(sql, args = []) {
    async function all() {
      const statement = text => db.prepare(text).bind(...args).all();
      const plan = (await statement(`EXPLAIN QUERY PLAN ${sql}`)).results.map(row => row.detail);
      const key = Object.keys(plans).find(k => JSON.stringify(plans[k]) === JSON.stringify(plan)) ?? `plan${Object.keys(plans).length}`;
      plans[key] = plan;
      (sample.plans ??= []).push(key);
      const result = await statement(sql);
      sample.statements++;
      for (const key of ['rows_read', 'rows_written']) sample[key] += result.meta[key];
      return result;
    }
    return { bind: (...params) => prepare(sql, params), all, run: all, async first(column) {
      const [row] = (await all()).results;
      return row ? (column ? row[column] : row) : null;
    } };
  }
  const DB = { prepare };
  const items = Array.from({ length: 240 }, (_, i) => ({ itemId: i + 1, name: i === 32 ? '苹果' : `花${i}`, tabs: [i % 2 ? '甲' : '乙'] }));
  const catalog = { version: 1, crops: { crops: [{ cropId: 1 }], priceMin: 1, priceMax: 100 }, shop: { items } };
  const ctx = { env: { DB, ASSETS: { fetch: async () => Response.json(catalog) } }, request: new Request('https://local.invalid/') };
  const page = query => readShopPage(ctx, new URLSearchParams(query));
  const rows = n => `WITH RECURSIVE seq(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM seq WHERE i < ${n})`;
  for (const [posts, perPost] of [[10, 2], [1000, 24]]) {
    await db.prepare('DELETE FROM market_posts').run();
    await db.prepare(`${rows(posts)} INSERT INTO market_posts SELECT printf('%016d', i), 'shop', ?, 'u:'||i, 'nick', '', i, i, i, i FROM seq`).bind(period.period).run();
    await db.prepare(`${rows(perPost)} INSERT INTO market_items SELECT p.id||':'||i, p.id, (p.created_at*${perPost}+i-1)%240+1, NULL, 0, p.updated_at FROM market_posts p CROSS JOIN seq`).run();
    start(`${posts}x${perPost} page2`);
    const result = await page('page=2');
    assert.deepEqual(result.totals, { posts, items: Math.min(posts * perPost, 240) });
    assert.equal(result.pageSize, 24);
    if (posts === 10) continue;
    assert.deepEqual(result.itemIds, items.slice(24, 48).map(x => x.itemId));
    assert.deepEqual(result.posts.map(p => p.updatedAt), Array.from({ length: 10 }, (_, i) => 991 - i * 10));
    for (const [query, expected] of [['seed=33&q=xxx', [33]], ['q=pg', [33]], ['shelf=甲', items.slice(0,48).filter(x => x.itemId % 2 === 0).map(x => x.itemId)], ['q=不存在', []], ['page=999', items.slice(-24).map(x => x.itemId)]]) {
      start(query);
      const filtered = await page(query);
      assert.deepEqual(filtered.itemIds, expected);
      assert.deepEqual(filtered.totals, result.totals);
    }
  }
  // A valid catalog ID from a past period and a hidden ID from this period must both be excluded.
  await db.prepare(`DELETE FROM market_posts`).run();
  await db.prepare(`INSERT INTO market_posts SELECT printf('%016d', i), 'shop', CASE WHEN i=1 THEN 'past' ELSE ? END,
    'u:'||i, 'nick', '', i, i, i, i FROM (${rows(4)} SELECT i FROM seq)`).bind(period.period).run();
  await db.prepare(`INSERT INTO market_items SELECT id, id, CASE created_at WHEN 1 THEN 1 WHEN 2 THEN 999 ELSE 2 END,
    NULL, 0, updated_at FROM market_posts`).run();
  await db.prepare(`INSERT INTO market_likes VALUES(printf('%016d',3),2,'like',1)`).run();
  start('period and catalog isolation');
  const isolated = await page('page=2');
  assert.deepEqual(isolated.totals, { posts: 2, items: 1 });
  assert.deepEqual(isolated.itemIds, [2]);
  assert.equal(isolated.page, 1);
  assert.deepEqual(isolated.posts.map(p => p.items[0].likes), [0, 1]);
  start('rate21');
  for (let i = 1; i <= 21; i++) {
    const limit = await checkRateLimit(DB, 'synthetic', 1);
    assert.equal(limit.allowed, i <= 20);
    assert.equal(limit.count, i);
  }
  start('bucket reset');
  assert.equal((await checkRateLimit(DB, 'synthetic', RATE_LIMIT_WINDOW_MS)).count, 1);
  const marks = new Map();
  const prefix = `market:consignments:sold-out:${period.period}:`;
  for (let i = 0; i < 1001; i++) marks.set(prefix + String(i).padStart(16, '0'), '1');
  const kv = {
    async list({ prefix, cursor = 0 }) {
      sample.list++;
      const names = [...marks.keys()].filter(key => key.startsWith(prefix));
      const end = Number(cursor) + 1000;
      return { keys: names.slice(Number(cursor), end).map(name => ({ name })), cursor: String(end), list_complete: end >= names.length };
    },
    async get(key) { sample.get++; return marks.get(key) ?? null; },
    async put(key, value) { sample.put++; marks.set(key, value); },
  };
  start('soldOut10');
  for (let i = 0; i < 10; i++) assert.equal((await readSoldOutIds(kv, period.period)).size, 1001);
  const id = 'abcdefgh12345678';
  await db.prepare(`INSERT INTO market_consignments VALUES(?, ?, 'x', '', '', '', '{}', 'sync', 1, 1)`).bind(id, period.period).run();
  start('mark twice and read');
  for (let i = 0; i < 2; i++) await markConsignmentSoldOut(DB, kv, period, id);
  assert.equal(sample.put, 1);
  assert.ok((await readSoldOutIds(kv, period.period)).has(id));
  start('marker refresh');
  marks.set(prefix + 'another123456789', '1');
  const now = Date.now;
  try {
    Date.now = () => now() + 5_001;
    assert.ok((await readSoldOutIds(kv, period.period)).has('another123456789'));
  } finally {
    Date.now = now;
  }
  start('new period');
  assert.equal((await readSoldOutIds(kv, period.period + '-next')).size, 0);
  console.log(JSON.stringify({ node: process.version, measurements, plans }, null, 2));
} finally {
  await mf.dispose();
}
