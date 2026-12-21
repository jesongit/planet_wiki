import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { cropPeriod, shopPeriod } from '../functions/_lib/period.ts';
import { onRequestPut, validSnapshot } from '../functions/api/market/sync/[channel]/[period].ts';
import { onRequestGet } from '../functions/api/market/sync/status.ts';

const key = 'mkt_sync_' + randomBytes(32).toString('base64url');
const now = Date.now();
const day = shopPeriod(now).period;
const crop = cropPeriod(now).period;
const post = { id: 'abcdefghijklmnop', profile: { nick: '+友友', uid: '', starCode: 'abc_123' },
  period: day, createdAt: now, updatedAt: now };
const stats = { updatedAt: now, likes: 0, reports: 0 };
const shop = { posts: [{ ...post, items: [{ itemId: 10, ...stats }, { itemId: 20, inside: true, ...stats }] }],
  totals: { posts: 1, items: 2 } };
const crops = { posts: [{ ...post, period: crop, profile: { nick: '友友', uid: '123', starCode: '' },
  entries: [{ cropId: 30212, price: 24, ...stats }] }], totals: { posts: 1, items: 1 } };
const entry = { itemId: 43043, quantityMin: 1, quantityMax: 1, priceMin: 0, priceMax: 0, stars: 3,
  size: 0, sizeTag: null, shiny: false, xianyuPrice: null, xianyuUrl: null };

function context(body, headers = {}) {
  return { request: new Request(`https://example.org/api/market/sync/shop/${day}`, {
    method: 'PUT', body, duplex: 'half', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...headers },
  }), params: { channel: 'shop', period: day }, env: { MARKET_SYNC_KEY: key } };
}

async function check(ctx, status) {
  const response = await onRequestPut(ctx);
  assert.equal(response.status, status);
  assert.match(response.headers.get('cache-control'), /no-store/);
  assert.deepEqual(await response.json(), { success: status === 200 });
}

test('插件三种原始快照，未知体长和价格，换期清空', () => {
  assert.ok(validSnapshot('shop', day, shop));
  assert.ok(validSnapshot('crops', crop, crops));
  assert.ok(validSnapshot('consignments', day, [{ ...post, entry }]));
  assert.ok(validSnapshot('consignments', day, []));
  assert.ok(validSnapshot('crops', crop, { posts: [], totals: { posts: 0, items: 0 } }));
  assert.ok(validSnapshot('crops', crop, { posts: Array.from({ length: 20 }, (_, i) => ({ ...crops.posts[0],
    id: String(i).padStart(16, '0'), profile: { ...post.profile, uid: String(i + 1) } })), totals: { posts: 30, items: 1 } }));
});

test('拒绝私密字段、跨期条目、错误统计、重复记录和无效报价', () => {
  for (const modify of [x => x.posts[0].profile.region = 'private', x => x.posts[0].editToken = 'private',
    x => x.posts[0].entries[0].price = -1, x => x.posts[0].period = day, x => x.posts[0].profile.uid = 'bad',
    x => x.posts.push(x.posts[0]), x => x.totals.items++, x => x.posts[0].entries[0].likes++,
    x => x.posts[0].entries.push(x.posts[0].entries[0])]) {
    const copy = structuredClone(crops);
    modify(copy);
    assert.equal(validSnapshot('crops', crop, copy), false);
  }
  for (const change of [{ xianyuUrl: 'private' }, { priceMax: 1 }, { size: -1 }, { quantityMax: 10 }, { sizeTag: 'min' }]) {
    assert.equal(validSnapshot('consignments', day, [{ ...post, entry: { ...entry, ...change } }]), false);
  }
});

test('仅专用 Bearer 密钥可上传，错误响应禁缓存且不回显输入', async () => {
  for (const Authorization of ['', key, `Bearer ${key}x`, `Bearer ${key.slice(0, -1)}${key.endsWith('A') ? 'B' : 'A'}`]) {
    const ctx = context('private', { Authorization });
    await check(ctx, 401);
    assert.equal(ctx.request.bodyUsed, false);
  }
  await check({ ...context('private'), env: { SLINK_ADMIN_TOKEN: key, MARKET_DEV: '1' } }, 503);
  await check({ ...context('private'), env: { MARKET_SYNC_KEY: 'short' } }, 503);
  await check({ ...context('private'), params: { channel: 'shop', period: crop } }, 409);
  await check({ ...context('private'), params: { channel: 'other', period: day } }, 404);
  await check(context('private', { 'Content-Type': 'text/plain' }), 415);
  await check(context('private'), 400);
  await check(context('[]'), 400);
  await check(context(Uint8Array.of(255)), 400);
  await check(context(JSON.stringify(shop)), 503);
});

test('状态核对只读三频道当期摘要，拒绝未授权和跨期响应，不泄露内部错误', async t => {
  t.mock.method(Date, 'now', () => now);
  const digests = new Map([[`market:public:v1:shop:${day}`, 'a'.repeat(64)]]);
  const reads = [];
  const db = { prepare(sql) {
    assert.match(sql, /part\s*=\s*-1/);
    return {bind: bucket => ({first: async () => { reads.push(bucket); return digests.get(bucket) ?? null; }})};
  }};
  const get = (DB, auth = `Bearer ${key}`) => onRequestGet({env:{DB, MARKET_SYNC_KEY:key},
    request:new Request('https://example.org/api/market/sync/status',{headers:{Authorization:auth}})});
  assert.equal((await get(db, 'invalid')).status, 401);
  assert.equal(reads.length, 0);
  assert.equal((await get(undefined)).status, 503);
  const res = await get(db);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control'), /no-store/);
  assert.deepEqual(await res.json(), {success:true, channels:{crops:{period:crop,digest:null},
    shop:{period:day,digest:'a'.repeat(64)},consignments:{period:day,digest:null}}});
  assert.equal(reads.length, 3);
  const failed = await get({prepare(){throw Error('private');}});
  assert.equal(failed.status,503);
  assert.deepEqual(await failed.json(),{success:false});
  digests.set(`market:public:v1:shop:${day}`, 'private');
  const malformed = await get(db);
  assert.equal(malformed.status,503);
  assert.deepEqual(await malformed.json(),{success:false});
  digests.clear();
  Date.now.mock.mockImplementationOnce(() => now);
  Date.now.mock.mockImplementation(() => now + 86400000);
  assert.equal((await get(db)).status,409);
});

test('25 MiB 限制同时检查声明长度和实际分块字节数', async () => {
  const ctx = context('{}', { 'Content-Length': String(25 * 1024 * 1024 + 1) });
  await check(ctx, 413);
  assert.equal(ctx.request.bodyUsed, false);
  const chunk = new Uint8Array(1024 * 1024).fill(32);
  const stream = new ReadableStream({ start(controller) {
    for (let i = 0; i < 25; i++) controller.enqueue(chunk);
    controller.enqueue(Uint8Array.of(32));
    controller.close();
  } });
  await check(context(stream, { 'Content-Length': '1' }), 413);
});

test('同一快照重复 PUT 只写一次，变化时才清缓存，存储错误不外泄', async t => {
  let hash, writes = 0;
  const cleared = [];
  const original = globalThis.caches;
  globalThis.caches = { open: async () => ({ delete: async url => cleared.push(url) }) };
  t.after(() => { if (original === undefined) delete globalThis.caches; else globalThis.caches = original; });
  const db = {
    prepare() { return { bind: (...args) => ({ args, first: async () => hash }) }; },
    async batch(statements) {
      writes++;
      hash = statements.find(s => s.args[1] === -1)?.args[2];
    },
  };
  for (const value of [shop, shop, { posts: [], totals: { items: 0, posts: 0 } }]) {
    const ctx = context(JSON.stringify(value));
    ctx.env.DB = db;
    await check(ctx, 200);
  }
  assert.equal(writes, 2);
  assert.equal(cleared.length, 2);
  assert.ok(cleared.every(url => url.endsWith(`/shop/${day}`)));
  const ctx = context(JSON.stringify(shop));
  ctx.env.DB = { prepare() { throw Error('private'); } };
  await check(ctx, 503);
  assert.equal(cleared.length, 2);
});
