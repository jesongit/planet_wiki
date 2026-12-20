import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet, onRequestPost } from '../functions/api/market/consignments/index.ts';
import { onRequestDelete, onRequestPatch } from '../functions/api/market/consignments/[id].ts';
import { onRequestPost as sell } from '../functions/api/market/consignments/[id]/sold-out.ts';
import { shopPeriod } from '../functions/_lib/period.ts';
import { consignmentCatalog, getConsignmentPriceRange } from '../src/lib/consignment.ts';

const profile = { uid: '12345', starCode: 'demo', nick: '小花' };
const item = consignmentCatalog.find(row => row.category === '作物果实' && row.basePrice >= 2);
const stars = item.stars[0] ?? null;
const price = getConsignmentPriceRange(item.basePrice, stars).min;
const entry = { itemId: item.id, quantityMin: 1, quantityMax: 1, priceMin: price, priceMax: price, stars,
  size: null, sizeTag: null, shiny: false, xianyuPrice: null, xianyuUrl: null };

function fixture() {
  const { period, resetAt } = shopPeriod(Date.now());
  const snapshot = `market:public:v1:consignments:${period}`;
  const storage = new Map();
  const KV = {
    async list({ prefix, cursor = '0' }) {
      const all = [...storage.keys()].filter(k => k.startsWith(prefix)).sort();
      const next = Number(cursor) + 2;
      return { keys: all.slice(+cursor, next).map(name => ({ name, metadata: storage.get(name).metadata })),
        list_complete: next >= all.length, cursor: String(next) };
    },
    async get(key, type) {
      if (Array.isArray(key)) return new Map(await Promise.all(key.map(async k => [k, await this.get(k, type)])));
      const raw = storage.get(key)?.value ?? null;
      return type === 'json' ? JSON.parse(raw) : raw;
    },
    async put(key, value, options) {
      assert.ok(!storage.has(key), `重复写键 ${key}`);
      assert.equal(options.expiration, Math.ceil(Date.parse(resetAt) / 1000) + 300);
      if (options.metadata) assert.ok(Buffer.byteLength(JSON.stringify(options.metadata)) <= 1024);
      storage.set(key, { value, ...options });
    },
  };
  const env = { KV, MARKET_DEV: '1' };
  const origin = 'https://local.test';
  async function run(handler, { id, body, query = '', headers = { origin } } = {}) {
    const method = handler === onRequestGet ? 'GET' : handler === onRequestPatch ? 'PATCH' : handler === onRequestDelete ? 'DELETE' : 'POST';
    const request = new Request(origin + '/api/market/consignments' + query, { headers, method, body: JSON.stringify(body) });
    const res = await handler({ env, request, params: { id } });
    return { status: res.status, data: res.status === 204 ? null : await res.json() };
  }
  function sync(count) {
    const rows = Array.from({ length: count }, (_, n) => ({ id: String(n).padStart(16, '0'), period, profile, entry,
      createdAt: 99, updatedAt: 100 - n % 2 }));
    storage.set(snapshot, { value: JSON.stringify(rows) });
    return rows;
  }
  return { period, storage, run, sync, snapshot, env };
}

test('寄售默认 KV，发布原子组包、管理密钥隔离、修改与下架互不覆盖', async () => {
  const { period, storage, run, sync, snapshot } = fixture();
  sync(1);
  const original = storage.get(snapshot).value;
  const body = { period, profile, entries: Array(30).fill(entry) };
  assert.equal((await run(onRequestPost, { body, headers: {} })).status, 403);
  assert.equal((await run(onRequestPost, { body: { ...body, entries: [] } })).status, 400);
  const published = await run(onRequestPost, { body });
  assert.equal(published.status, 201);
  const [first, second] = published.data.listings;
  assert.equal(storage.size, 2);
  assert.equal(new Set(published.data.listings.map(row => row.id)).size, 30);
  assert.equal(first.editToken.length, 32);
  assert.ok(![...storage.values()].some(row => row.value.includes(first.editToken)));
  const change = { profile, period, entry: { ...entry, priceMin: price + 1, priceMax: price + 1 }, editToken: first.editToken };
  assert.equal((await run(onRequestPatch, { id: second.id, body: change })).status, 404);
  assert.equal((await run(onRequestPatch, { id: first.id, body: { ...change, profile: { ...profile, uid: '098' } } })).status, 404);
  assert.equal((await run(onRequestPatch, { id: first.id, body: change })).status, 200);
  const list = (await run(onRequestGet)).data.listings;
  assert.equal(list.length, 31);
  assert.equal(list.find(row => row.id === first.id).entry.priceMin, price + 1);
  assert.doesNotMatch(JSON.stringify(list), /editToken|hash/);
  assert.equal((await run(onRequestDelete, { id: first.id, body: change })).status, 204);
  assert.equal((await run(onRequestPatch, { id: first.id, body: change })).status, 404);
  assert.equal((await run(onRequestDelete, { id: '0000000000000000', body: change })).status, 404);
  assert.equal((await run(onRequestGet)).data.listings.length, 30);
  assert.equal(storage.get(snapshot).value, original);
});

test('寄售快照合并玩家发布，首页预览及连续游标按价格、时间、ID 排序，普通列表上限 200', async () => {
  const { period, run, sync } = fixture();
  sync(204);
  for (let i = 0; i < 2; i++) await run(onRequestPost, { body: { period, profile, entries: [entry, entry, entry] } });
  assert.equal((await run(onRequestGet)).data.listings.length, 200);
  const { groups, preview } = (await run(onRequestGet, { query: '?view=index&preview=1' })).data;
  assert.equal(groups[0].count, 210);
  assert.equal(preview[0].listings.length, 5);
  const all = [...preview[0].listings];
  let cursor = preview[0].nextCursor;
  const query = `?view=quotes&groups=${item.id}::0&period=${period}`;
  while (cursor) {
    const page = (await run(onRequestGet, { query: query + '&cursor=' + cursor })).data.groups[0];
    assert.equal(page.listings.length, Math.min(15, 210 - all.length));
    all.push(...page.listings);
    cursor = page.nextCursor;
  }
  assert.equal(new Set(all.map(row => row.id)).size, 210);
  assert.deepEqual(all, [...all].sort((a,b) => b.updatedAt - a.updatedAt || (a.id > b.id ? -1 : 1)));
  assert.equal((await run(onRequestGet, { query: query.replace(period,'2000-01-01') })).status, 409);
  assert.equal((await run(onRequestGet, { query: query + '&cursor=zzz' })).status, 400);
});

test('售罄标记读取所有 KV 分页，忽略无效 ID 与其他周期的标记', async () => {
  const { period, run, sync, storage } = fixture();
  const rows = sync(7);
  const mark = (which, id) => storage.set(`market:consignments:sold-out:${which}:${id}`, { value: '1' });
  for (const { id } of rows.slice(0, 5)) mark(period, id);
  mark('2000-01-01', rows[5].id);
  mark(period, 'invalid');
  const list = (await run(onRequestGet)).data.listings;
  assert.deepEqual(list.map(row => row.id).sort(), rows.slice(5).map(row => row.id));
});

test('售罄在多次快照替换后生效，未知报价不写标记，旧周期与缺少 KV 拒绝操作', async () => {
  const { period, run, sync, storage, env } = fixture();
  const [imported] = sync(1);
  const { data } = await run(onRequestPost, { body: { period, profile, entries: [entry] } });
  const size = storage.size;
  assert.equal((await run(sell, { id: 'x'.repeat(16), body: { period } })).status, 204);
  assert.equal(storage.size, size);
  for (const { id } of [imported, data.listings[0]]) {
    assert.equal((await run(sell, { id, body: { period: '2000-01-01' } })).status, 409);
    for (let i=0; i<2; i++) assert.equal((await run(sell, { id, body: { period } })).status, 204);
  }
  sync(2);
  assert.equal((await run(onRequestGet)).data.listings.length, 1);
  delete env.KV;
  assert.equal((await run(onRequestGet)).status, 503);
});

test('寄售跨视图只加载一次索引，缓存不含管理凭据，编辑、售罄和下架立即失效',async t=>{
  const {run,period,env,sync}=fixture();
  const cache=new Map();const original=globalThis.caches;
  globalThis.caches={open:async()=>({match:async k=>cache.get(k)?.clone(),put:async(k,v)=>cache.set(k,v),delete:async k=>cache.delete(k)})};
  t.after(()=>{globalThis.caches=original});
  const list=t.mock.method(env.KV,'list');
  const [row]=sync(1);
  const get=async()=> (await run(onRequestGet)).data.listings;
  assert.equal((await get()).length,1);
  for(let i=0;i<9;i++)assert.equal((await run(onRequestGet,{query:'?view=index&preview=1'})).status,200);
  assert.equal(list.mock.callCount(),2);
  const [sale]=(await run(onRequestPost,{body:{profile,period,entries:[entry]}})).data.listings;
  assert.equal((await get()).length,2);
  assert.doesNotMatch(await [...cache.values()][0].clone().text(),/editToken|hash/);
  const body={profile,period,editToken:sale.editToken,entry:{...entry,priceMin:price+1,priceMax:price+1}};
  assert.equal((await run(onRequestPatch,{id:sale.id,body})).status,200);
  assert.equal((await get()).find(x=>x.id===sale.id).entry.priceMin,price+1);
  assert.equal((await run(sell,{id:row.id,body:{period}})).status,204);
  assert.equal((await get()).length,1);
  assert.equal((await run(onRequestDelete,{id:sale.id,body})).status,204);
  assert.equal((await get()).length,0);
});
