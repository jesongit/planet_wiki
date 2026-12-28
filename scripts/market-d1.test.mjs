import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { D1Market, saveSnapshot } from '../functions/_lib/market-d1.ts';
import { requireMarketKV } from '../functions/_lib/market-kv.ts';
import { publishKVConsignments, kvConsignmentView, markKVSoldOut } from '../functions/_lib/kv-consignments.ts';
import { onRequestPost as world } from '../functions/api/market/world.ts';
import { cropPeriod, shopPeriod } from '../functions/_lib/period.ts';
import { resetCatalogCache } from '../functions/_lib/catalog.ts';
import { validateConsignment } from '../src/lib/consignment.ts';

function fixture(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec(readFileSync(new URL('./market-d1.sql',import.meta.url),'utf8'));
  const db = {
    prepare(query) {
      const stmt = sql.prepare(query);
      return { bind(...args) {
        const execute = () => ({results: stmt.all(...args),meta:{rows_read:0}});
        return { all:execute, run:execute, first:field=>stmt.get(...args)?.[field] ?? null };
      } };
    },
    batch(statements) {
      sql.exec('BEGIN');
      try { const rows = statements.map(s=>s.run()); sql.exec('COMMIT'); return rows; }
      catch (e) {sql.exec('ROLLBACK'); throw e;}
    },
  };
  const store = requireMarketKV({env:{DB:db, KV:new Proxy({},{get(){throw Error('KV accessed')}})}});
  assert.ok(store instanceof D1Market);
  return {db,sql,store};
}

test('世界行情共用一个房主，按组返回回执，缺失体长不编造数据，售罄核对归属', async t => {
  const { db, store } = fixture(t);
  resetCatalogCache();
  t.after(resetCatalogCache);
  const at = Date.parse('2026-12-16T11:00:00+08:00');
  t.mock.timers.enable({ apis: ['Date'], now: at });
  const { period } = shopPeriod(at);
  const profile = { uid: '000123', nick: '测试' };
  const catalog = { version: 1,
    crops: { priceMin: 1, priceMax: 99, crops: [{ cropId: 1, name: '小麦' }] },
    shop: { items: Array.from({ length: 51 }, (_, i) => ({ itemId: i + 1, name: '摆件' + i, tabs: ['家具'] })) },
  };
  const origin = 'https://market.test';
  async function send(parts, owner = profile, headers = { origin }) {
    const request = new Request(origin + '/api/market/world', { method:'POST', headers, body: JSON.stringify({profile:owner, parts}) });
    return world({request, env:{DB:db, MARKET_DEV:'1', ASSETS:{fetch:async()=>Response.json(catalog)}}});
  }
  const crops = { channel:'crops', period:cropPeriod(at).period, entries:[{cropId:1, price:41}] };
  const shop = { channel:'shop', period, items:catalog.shop.items.map(({itemId})=>({itemId, inside:true})) };
  const fish = {itemId:43018, shiny:true, quantityMin:1, quantityMax:1, priceMin:100, priceMax:100};
  const rack = {channel:'consignments', period, entries:[fish]};
  assert.equal(validateConsignment(fish).ok, false);
  assert.equal((await send([shop], profile, {})).status, 403);
  assert.equal((await send([shop,shop])).status, 400);
  assert.equal((await send([{...rack,profile}])).status, 400);
  const res = await send([crops,shop,rack]);
  assert.equal(res.status, 200);
  const { results } = await res.json();
  assert.deepEqual(results.map(r=>r.status), [201,201,201]);
  assert.equal(results[0].post.entries[0].price,41);
  assert.equal(results[1].post.items.length,51);
  const [row] = results[2].listings;
  assert.equal(row.profile.uid,profile.uid);
  assert.equal(row.profile.starCode,'');
  assert.equal(row.entry.shiny,true);
  for (const key of ['stars','size','sizeTag']) assert.equal(row.entry[key],null);
  assert.ok(!JSON.stringify(results).includes('editToken'));
  const sold = { channel:'sold', period, id:row.id };
  const other = await (await send([sold],{...profile,uid:'456'})).json();
  assert.equal(other.results[0].status,404);
  assert.equal((await kvConsignmentView(store,period)).listings.length,1);
  const wood = {...fish,itemId:30113,shiny:false,priceMin:5,priceMax:5};
  const mixed = await (await send([
    {...crops, entries:[{cropId:1,price:42}]}, {...shop, period:'old'},
    {...rack,entries:[{...fish,size:99}]}, {...rack,entries:[wood]}, sold,
  ], {...profile,starCode:'TEST1234'})).json();
  assert.deepEqual(mixed.results.map(r=>r.status),[409,409,400,201,201]);
  assert.equal(mixed.results[4].id, row.id);
  const view = await kvConsignmentView(store,period);
  assert.deepEqual(view.listings.map(l=>l.entry.itemId),[30113]);
  assert.equal(view.listings[0].profile.starCode,'TEST1234');
  const again = await (await send([sold, {...sold,id:view.listings[0].id}])).json();
  assert.deepEqual(again.results.map(r=>r.status),[201,201]);
  assert.equal((await kvConsignmentView(store,period)).listings.length,0);
});

test('D1 分片跨 UTF-8 边界，重复同步不写，批次失败保留旧版本，缩短不残留',async t=>{
  const {db,sql,store}=fixture(t);
  const save=data=>saveSnapshot(db,'shop','today',Date.now()+60000,JSON.stringify(data));
  const data={nick:'星🌱'.repeat(300000)};
  assert.equal(await save(data),true);
  assert.equal(await save(data),false);
  sql.exec(`CREATE TRIGGER fail BEFORE INSERT ON planet_market_v2 WHEN NEW.part=1 BEGIN SELECT RAISE(ABORT,'fail'); END`);
  await assert.rejects(save({...data,other:1}));
  assert.deepEqual(await store.snapshot('shop','today'),data);
  assert.equal(await save([]),true);
  assert.deepEqual(await store.snapshot('shop','today'),[]);
  assert.equal(await store.snapshot('shop','tomorrow'),null);
});

test('D1 投稿并发追加、迁移重放、换页、限流和生产绑定保护',async t=>{
  const {store}=fixture(t);
  const until=Date.now()+60000;
  await Promise.all(Array.from({length:80},(_,i)=>store.append('board',`b:${i}`,JSON.stringify({i}),until)));
  await store.append('board','b:0','null',until);
  await store.append('board','big',JSON.stringify('a'.repeat(1200000)),until);
  await store.append('board','after','1',until);
  const events=await store.events('board');
  assert.equal(events.size,82); assert.equal(events.get('b:0').i,0);
  const attempts=await Promise.allSettled(Array.from({length:25},()=>store.limit('market','example')));
  assert.equal(attempts.filter(r=>r.status==='fulfilled').length,20);
  assert.equal(attempts.filter(r=>r.reason?.status===429).length,5);
  await store.limit('journal-share','example');
  assert.throws(()=>requireMarketKV({env:{MARKET_D1_REQUIRED:'1',KV:{}}}),{status:503});
});

test('D1 寄售发布、售罄与公开数据隔离',async t=>{
  const {store}=fixture(t);
  const current={period:'today',resetAt:new Date(Date.now()+60000).toISOString()};
  const [row]=await publishKVConsignments(store,current,{nick:'示例',uid:'1',starCode:''},[{itemId:1,shiny:false,priceMin:5,priceMax:5}],Date.now());
  const view=()=>kvConsignmentView(store,'today');
  const data=await view();assert.equal(data.listings.length,1);
  assert.ok(!JSON.stringify(data).includes(row.editToken));
  await markKVSoldOut(store,current,row.id);
  assert.equal((await view()).listings.length,0);
});
