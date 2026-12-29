import assert from 'node:assert/strict';
import test from 'node:test';
import * as crops from '../functions/api/market/crops/index.ts';
import * as shop from '../functions/api/market/shop/index.ts';
import { resetCatalogCache } from '../functions/_lib/catalog.ts';
import { cropPeriod, shopPeriod } from '../functions/_lib/period.ts';
import { isShopPage } from '../src/lib/shop-page-shape.ts';

const origin = 'https://market.example';
const profile = (uid = '123') => ({ uid, starCode: '', nick: '玩家' });
const catalog = {
  version: 1,
  crops: { priceMin: 1, priceMax: 99, crops: [{ cropId: 1, name: '小麦' }, { cropId: 2, name: '番茄' }] },
  shop: { items: Array.from({ length: 26 }, (_, i) => ({ itemId: i + 1, name: `台灯${i + 1}`, tabs: [i === 25 ? '备忘所需' : '家具'] })) },
};

function fixture(t, channel) {
  const now = Date.parse('2026-12-16T11:00:00+08:00');
  t.mock.timers.enable({ apis: ['Date'], now });
  resetCatalogCache();
  t.after(resetCatalogCache);
  const handlers = channel === 'crops' ? crops : shop;
  const current = (channel === 'crops' ? cropPeriod : shopPeriod)(now);
  const snapshotKey = `market:public:v1:${channel}:${current.period}`;
  const data = new Map();
  const writes = [];
  const kv = {
    async get(key, format) {
      assert.equal(format, 'json');
      if (Array.isArray(key)) return new Map(key.map(name => [name, data.get(name) ?? null]));
      return data.get(key) ?? null;
    },
    async list({ prefix }) {
      return { keys: [...data.keys()].filter(name => name.startsWith(prefix)).reverse().map(name => ({ name })), list_complete: true };
    },
    async put(key, value, options) {
      assert.ok(!data.has(key));
      writes.push({ key, options });
      data.set(key, JSON.parse(value));
    },
  };
  async function request(query = '', body, options = {}) {
    const env = { MARKET_DEV: '1', KV: kv, ASSETS: { fetch: async () => Response.json(catalog) }, ...options };
    const request = new Request(`${origin}/api/market/${channel}${query}`, body === undefined ? {} : {
      method: 'POST', headers: { origin }, body: JSON.stringify(body),
    });
    return (body === undefined ? handlers.onRequestGet : handlers.onRequestPost)({ request, env });
  }
  function seed(posts, total = posts.length) {
    const ids = posts.flatMap(post => (post.entries ?? post.items).map(item => item.cropId ?? item.itemId));
    data.set(snapshotKey, { posts, totals: { posts: total, items: new Set(ids).size } });
  }
  function quote(cropId, price = 20) {
    return { id: `quote${cropId}`, profile: profile(String(cropId)), period: current.period,
      createdAt: now - 20, updatedAt: now - 10, entries: [{ cropId, price, updatedAt: now - 10 }] };
  }
  return { now, current, request, writes, seed, quote, data, kv };
}

test('手动发布只接受当期已有有效报价的作物，混报和确认替换均整单拒绝', async t => {
  const { request, current, seed, quote, writes, kv } = fixture(t, 'crops');
  const first = { profile: profile(), entries: [{ cropId: 1, price: 42 }] };
  const both = { ...first, period: current.period, entries: [...first.entries, { cropId: 2, price: 24 }] };
  async function reject(body, code, name) {
    const response = await request('', body);
    assert.equal(response.status, 409);
    const { error } = await response.json();
    assert.equal(error.code, code);
    if (name) assert.ok(error.message.includes(name));
    assert.equal(writes.length, 0);
  }
  await reject(first, 'CROP_UNAVAILABLE', '小麦');
  seed([quote(1), { ...quote(2), period: '2026-12-15-0' }]);
  await reject(both, 'CROP_UNAVAILABLE', '番茄');
  await reject({ ...both, confirmReplace: true, source: 'world' }, 'CROP_UNAVAILABLE', '番茄');
  for (const price of [null, 0, 1.5, 100]) {
    seed([quote(1), quote(2, price)]);
    await reject(both, 'CROP_UNAVAILABLE', '番茄');
  }
  seed([quote(1, 1), quote(2, 99)]);
  await reject({ ...both, period: '2026-12-15-0' }, 'PERIOD_CHANGED');
  const list = t.mock.method(kv, 'list');
  assert.equal((await request('', both)).status, 201);
  assert.equal(list.mock.callCount(), 1);
  seed([]);
  assert.equal((await request('', { ...first, profile: profile('456') })).status, 201);
  assert.equal(writes.length, 2);
});

test('菜价从快照与玩家独立记录合并，保留冲突确认、旧时间保护与换期隔离', async t => {
  const { now, current, request, writes, seed, quote } = fixture(t, 'crops');
  const base = { id: 'source', profile: profile(), period: current.period, createdAt: now - 50, updatedAt: now - 10 };
  seed([{ ...base, entries: [{ cropId: 1, price: 32, updatedAt: now - 10, likes: 37, reports: 2 }] }, quote(2)], 48);
  const changes = { profile: profile(), entries: [{ cropId: 1, price: 60 }, { cropId: 2, price: 50 }] };
  const denied = await request('', changes);
  assert.equal(denied.status, 409);
  assert.equal((await denied.json()).error.code, 'REPLACE_CONFIRM');
  assert.equal(writes.length, 0);
  const saved = await request('', { ...changes, confirmReplace: true });
  assert.equal(saved.status, 201);
  assert.equal((await saved.json()).post.id, 'source');
  assert.equal(writes.length, 1);
  assert.ok(writes[0].options.expiration > Date.parse(current.resetAt) / 1000);
  const same = await request('', changes);
  assert.equal(same.status, 201);
  assert.equal(writes.length, 1);
  seed([{ ...base, entries: [{ cropId: 1, price: 22, updatedAt: now - 2 }] }], 48);
  const list = await (await request()).json();
  assert.deepEqual(list.totals, { posts: 48, items: 2 });
  assert.deepEqual(list.posts[0].entries.map(item => item.price), [60, 50]);
  assert.ok(list.posts[0].entries.every(item => !('likes' in item) && !('reports' in item)));
  t.mock.timers.setTime(Date.parse(current.resetAt));
  assert.deepEqual((await (await request()).json()).posts, []);
});

test('玩家同时提交不同商品不会覆盖，商品分页按目录排序，支持名称、货架和指定商品', async t => {
  const { request, writes } = fixture(t, 'shop');
  const [first, second] = await Promise.all([
    request('', { profile: profile(), items: [{ itemId: 1, inside: true }] }),
    request('', { profile: profile(), items: Array.from({ length: 24 }, (_, i) => ({ itemId: i + 2 })) }),
  ]);
  assert.deepEqual([first.status, second.status], [201, 201]);
  assert.equal(writes.length, 2);
  const page = async query => (await request(`?view=page&${query}`)).json();
  const last = await page('page=999');
  assert.ok(isShopPage(last));
  assert.equal(last.page, 2);
  assert.deepEqual(last.itemIds, [25]);
  assert.deepEqual(last.totals, { posts: 1, items: 25 });
  assert.equal((await page('shelf=家具')).matchedItems, 25);
  assert.equal((await page('shelf=备忘所需')).matchedItems, 0);
  assert.deepEqual((await page('q=台灯25')).itemIds, [25]);
  assert.deepEqual((await page('seed=1&q=台灯25')).itemIds, [1]);
  assert.equal((await page('seed=1')).posts[0].items[0].inside, true);
  assert.equal((await request('', { profile: profile(), items: [{ itemId: 26 }] })).status, 400);
  assert.equal((await request('', undefined, { KV: undefined })).status, 503);
});

test('菜价在可见的100条内按价格优先，公开20条，拒绝榜外新报价', async t => {
  const { now, current, seed, request, writes } = fixture(t, 'crops');
  seed(Array.from({ length: 100 }, (_, i) => ({
    id: `id${i}`, profile: profile(String(i + 1)), period: current.period, createdAt: now - 500, updatedAt: now - 300 + i,
    entries: [{ cropId: 1, price: i === 0 ? 99 : 50, updatedAt: now - 300 + i }],
  })));
  const outside = await request('', { profile: profile(), entries: [{ cropId: 1, price: 10 }] });
  assert.equal(outside.status, 409);
  assert.equal((await outside.json()).error.code, 'OUTSIDE_TOP_LIMIT');
  assert.equal(writes.length, 0);
  const list = await (await request()).json();
  assert.equal(list.posts.length, 20);
  assert.equal(list.totals.posts, 100);
  assert.ok(list.posts.some(post => post.id === 'id0'));
});

test('同一身份的重叠提交按稳定顺序重放，读取时跨周期自动重查', async t => {
  const { request, data, kv, current, seed, quote } = fixture(t, 'crops');
  seed([quote(1)]);
  const change = price => request('', { profile: profile(), entries: [{ cropId: 1, price }], confirmReplace: true });
  assert.equal((await change(15)).status, 201);
  t.mock.timers.tick(1);
  await Promise.all([change(21), change(23)]);
  const first = await (await request()).json();
  const reversed = [...data].reverse();
  data.clear();
  for (const [key, value] of reversed) data.set(key, value);
  assert.deepEqual(await (await request()).json(), first);
  const list = kv.list;
  kv.list = async opts => {
    t.mock.timers.setTime(Date.parse(current.resetAt));
    return list(opts);
  };
  const next = await (await request()).json();
  assert.notEqual(next.period, current.period);
  assert.deepEqual(next.posts, []);
});

test('商店快照隐藏私人商品、公开最新10条，忽略旧点赞和举报', async t => {
  const { now, current, seed, request } = fixture(t, 'shop');
  seed(Array.from({ length: 11 }, (_, i) => ({
    id: `id${i}`, profile: profile(String(i + 1)), period: current.period, createdAt: now - 500, updatedAt: now - 300 + i,
    items: [1, 26].map(itemId => ({ itemId, updatedAt: now - 300 + i, likes: 100 - i, reports: i })),
  })));
  const list = await (await request()).json();
  assert.equal(list.posts.length, 10);
  assert.equal(list.totals.items, 1);
  assert.ok(!list.posts.some(post => post.id === 'id0'));
  assert.ok(list.posts.every(post => post.items.length === 1 && post.items[0].likes === 0 && post.items[0].reports === 0));
});

test('商店分页排除跨期、下架和私人商品，空页回到第一页', async t => {
  const { request, seed, current, now } = fixture(t, 'shop');
  seed([1, 999, 26, 2, 2].map((itemId, i) => ({
    id: `post${i}`, period: i === 0 ? '2000-01-01' : current.period, profile: profile(String(i + 1)),
    createdAt: now - 100, updatedAt: now - 10 + i, items: [{ itemId, updatedAt: now - 10 + i }],
  })));
  const page = await (await request('?view=page&page=2')).json();
  assert.deepEqual(page.totals, { posts: 2, items: 1 });
  assert.equal(page.page, 1);
  assert.equal(page.pageSize, 24);
  assert.deepEqual(page.itemIds, [2]);
  assert.deepEqual(page.posts.map(post => post.id), ['post4', 'post3']);
});

test('同一玩家重复提交不重写报价，限流记录独立计数且超限不再写入', async t => {
  const { request, writes, seed, quote } = fixture(t, 'crops');
  seed([quote(1)]);
  for (let i = 0; i <= 20; i++) {
    const response = await request('', { profile: profile(), entries: [{ cropId: 1, price: 42 }] }, { MARKET_DEV: undefined });
    assert.equal(response.status, i === 20 ? 429 : 201);
  }
  assert.equal(writes.filter(({ key }) => key.startsWith('market:rate:')).length, 20);
  assert.equal(writes.filter(({ key }) => key.startsWith('market:player:')).length, 1);
});

test('翻页和搜索共用公开榜单，写后失效，缓存过期和换期重新读 KV',async t=>{
  const {request,kv,current,now}=fixture(t,'shop');
  const cache=new Map();
  const original=globalThis.caches;
  globalThis.caches={open:async()=>({match:async k=>cache.get(k)?.clone(),put:async(k,v)=>cache.set(k,v),delete:async k=>cache.delete(k)})};
  t.after(()=>{globalThis.caches=original});
  const list=t.mock.method(kv,'list');
  const get=t.mock.method(kv,'get');
  const page=async q=>(await request('?view=page&'+q)).json();
  for(let i=0;i<10;i++)assert.deepEqual((await page('page='+i)).posts,[]);
  assert.equal(list.mock.callCount(),1);
  // 十次翻页共读一次市场榜单和一次资料版本。
  assert.equal(get.mock.callCount(),2);
  assert.equal(get.mock.calls.filter(call => call.arguments[0] === 'planet:site:1:active').length,1);
  assert.equal((await request('',{profile:profile(),items:[{itemId:1},{itemId:2}]})).status,201);
  assert.equal(cache.size,0);
  assert.deepEqual((await page('seed=2')).itemIds,[2]);
  assert.deepEqual((await page('q=台灯1')).itemIds,[1]);
  assert.equal(list.mock.callCount(),3);
  t.mock.timers.tick(61000);
  assert.equal(Date.parse((await page('')).now),now+61000);
  assert.equal(list.mock.callCount(),4);
  t.mock.timers.setTime(Date.parse(current.resetAt));
  assert.deepEqual((await page('')).posts,[]);
  globalThis.caches.open=async()=>{throw Error('no cache')};
  assert.deepEqual((await page('')).posts,[]);
  assert.equal(list.mock.callCount(),6);
});
