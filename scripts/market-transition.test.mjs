import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { cropPeriod, shopPeriod } from '../functions/_lib/period.ts';
import { resetCatalogCache } from '../functions/_lib/catalog.ts';
import { normalizeProfile } from '../functions/_lib/validate.ts';
import { sha256Hex } from '../functions/_lib/crypto.ts';
import { D1Market, saveSnapshot, snapshotDigest } from '../functions/_lib/market-d1.ts';
import { clearMarketView, marketView } from '../functions/_lib/market-edge.ts';
import { onRequestGet as consignments } from '../functions/api/market/consignments/index.ts';
import { consignmentCatalog, DEFAULT_CONSIGNMENT_CATEGORY } from '../src/lib/consignment.ts';
import { playerPrefix, requireMarketKV } from '../functions/_lib/market-kv.ts';
import { readKvRanked, writeKvRanked } from '../functions/_lib/kv-ranked.ts';
import { editKVConsignment, kvConsignmentView, markKVSoldOut, publishKVConsignments, withdrawKVConsignment } from '../functions/_lib/kv-consignments.ts';

const profile = { uid:'1', starCode:'', nick:'谷民' };
const entry = price => ({ itemId:1, shiny:false, priceMin:price, priceMax:price });
const now = Date.parse('2027-01-02T16:00:00+08:00'); // 发布延后仍按实际切换时间换期。

test('市场 UID 原样保留长字符串，兼容安全整数和旧星空码，拒绝可能串号的值', () => {
  for (const uid of ['00001234567890123456', '90071992547409931234', 123, Number.MAX_SAFE_INTEGER]) {
    assert.equal(normalizeProfile({ uid }).value.uid, String(uid));
  }
  assert.equal(normalizeProfile({ starCode: 'ABC' }).value.uid, '');
  for (const uid of [Number.MAX_SAFE_INTEGER + 1, -3, 3.5, ['123'], '12\u00003', '12\n3', '1'.repeat(21)]) {
    assert.equal(normalizeProfile({ uid, starCode: 'ABC' }).ok, false);
  }
});

function fixture(t) {
  t.mock.timers.enable({apis:['Date'], now});
  resetCatalogCache();
  t.after(resetCatalogCache);
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec(readFileSync(new URL('./market-d1.sql',import.meta.url),'utf8'));
  const DB = {
    prepare(query) {
      const stmt = sql.prepare(query);
      return {bind(...args) {
        const run = () => ({results:stmt.all(...args),meta:{rows_read:0}});
        return {all:run,run,first:key=>stmt.get(...args)?.[key] ?? null};
      }};
    },
    batch(statements) {
      sql.exec('BEGIN');
      try { const rows=statements.map(stmt=>stmt.run()); sql.exec('COMMIT'); return rows; }
      catch (error) { sql.exec('ROLLBACK'); throw error; }
    },
  };
  const keys = new Map();
  const reads = [];
  const KV = {
    async put(key,value,options) { keys.set(key,{value:JSON.parse(value),metadata:options.metadata}); },
    async get(key) {
      const get = name => { assert.ok(!name.startsWith('market:public:')); return keys.get(name)?.value ?? null; };
      return Array.isArray(key) ? new Map(key.map(name=>[name,get(name)])) : get(key);
    },
    async list({prefix,cursor='0'}) {
      reads.push(prefix);
      const names = [...keys.keys()].filter(name=>name.startsWith(prefix)).sort().reverse();
      const next = Number(cursor)+2;
      return { keys:names.slice(+cursor,next).map(name=>({name,metadata:keys.get(name).metadata})),
        cursor:String(next),list_complete:next>=names.length };
    },
  };
  const catalog = {version:1,crops:{priceMin:1,priceMax:99,crops:[{cropId:1,name:'麦'}]},
    shop:{items:[1,2,3].map(itemId=>({itemId,name:`灯${itemId}`,tabs:['家具']}))}};
  const ctx = {env:{DB,KV,MARKET_D1_REQUIRED:'1',MARKET_KV_TRANSITION:'1',ASSETS:{fetch:async()=>Response.json(catalog)}},
    request:new Request('https://market.test/api/market/shop')};
  return {ctx,sql,DB,KV,keys,reads,store:()=>requireMarketKV(ctx)};
}

function edgeCache(t) {
  const original = globalThis.caches;
  const cache = new Map();
  globalThis.caches = { open: async () => ({
    match: async key => cache.get(key)?.clone(),
    put: async (key, value) => cache.set(key, value),
    delete: async key => cache.delete(key),
  }) };
  t.after(() => { if (original === undefined) delete globalThis.caches; else globalThis.caches = original; });
  return cache;
}

test('市场切换标记只初始化一次，菜价与商店分别换期后不再访问 KV 玩家数据', async t => {
  const {ctx,sql,store,KV}=fixture(t);
  const crop=cropPeriod(), shop=shopPeriod();
  const clients=Array.from({length:6},store);
  const first=await Promise.all(clients.map(client=>client.legacyPlayers('crops',crop.period)));
  assert.ok(first.every(kv=>kv===KV));
  assert.equal(sql.prepare('SELECT COUNT(*) n FROM planet_market_v2').get().n,1);
  delete ctx.env.KV;
  await assert.rejects(store().legacyPlayers('shop',shop.period),{status:503});
  ctx.env.KV=KV;
  t.mock.timers.setTime(Date.parse(crop.resetAt));
  assert.equal(await store().legacyPlayers('crops',cropPeriod().period),undefined);
  assert.equal(await store().legacyPlayers('shop',shop.period),KV);
  assert.equal(await store().legacyPlayers('consignments',shop.period),KV);
  t.mock.timers.setTime(Date.parse(shop.resetAt));
  ctx.env.KV={
    get(key) { assert.equal(key,'planet:site:1:active'); return null; }, // 图鉴目录仍然从 KV 读取。
    list() { assert.fail('过渡期已结束'); },
  };
  await store().limit('market','test');
  for (const channel of ['shop','crops']) assert.deepEqual((await readKvRanked(ctx,channel)).posts,[]);
  assert.deepEqual((await kvConsignmentView(store(),shopPeriod().period)).listings,[]);
});

test('切换期合并 KV、D1 并发投稿及快照，同毫秒优先 D1，保留各自独立商品', async t => {
  const {ctx,DB,store,keys}=fixture(t);
  const {period,resetAt}=shopPeriod();
  const prefix=playerPrefix('shop',period);
  const change=(changeId,itemId,inside=false)=>({changeId,period,id:'shop',profile,createdAt:now,updatedAt:now,
    items:[{itemId,updatedAt:now,inside}]});
  keys.set(prefix+'zz',{metadata:change('zz',1)});
  keys.set(prefix+'b',{value:change('b',2)});
  const until=Date.parse(resetAt);
  await store().append(prefix,'a',JSON.stringify(change('a',1,true)),until);
  const snap=JSON.stringify({posts:[{...change('snap',3),profile:{...profile,uid:'2'}}],totals:{posts:1,items:1}});
  assert.equal(await snapshotDigest(DB,'shop',period),null);
  await saveSnapshot(DB,'shop',period,until,snap);
  assert.equal(await snapshotDigest(DB,'shop',period),await sha256Hex(snap));
  const result=await readKvRanked(ctx,'shop');
  assert.deepEqual(result.totals,{posts:2,items:3});
  assert.deepEqual(result.posts.find(p=>p.profile.uid==='1').items.map(i=>[i.itemId,!!i.inside]),[[1,true],[2,false]]);
  const crop=cropPeriod();
  const old={...change('old',1),period:crop.period,entries:[{cropId:1,price:20,updatedAt:now}]};
  delete old.items;
  keys.set(playerPrefix('crops',crop.period)+'old',{metadata:old});
  const post={profile,at:now,items:[{catalogId:1,price:21}]};
  const index={cropIds:new Set([1])};
  assert.equal((await writeKvRanked(store(),index,'crops',crop,post,'interactive')).conflicts[0].previousPrice,20);
  await writeKvRanked(store(),index,'crops',crop,post,'confirmed');
  assert.equal((await readKvRanked(ctx,'crops')).posts[0].entries[0].price,21);
  assert.equal(keys.size,3);
});

test('切换期旧寄售可编辑，KV 及 D1 下架和售罄跨快照生效，编辑权不泄露', async t => {
  const {store,KV,DB,keys,reads}=fixture(t);
  const current=shopPeriod();
  const {period,resetAt}=current;
  const [edit,withdraw,sold,late,mark]=await publishKVConsignments(KV,current,profile,Array(5).fill(entry(3)),now);
  await withdrawKVConsignment(KV,current,withdraw);
  await markKVSoldOut(KV,current,sold.id);
  const size=keys.size;
  const view=async()=> (await kvConsignmentView(store(),period)).listings;
  await assert.rejects(editKVConsignment(store(),current,{...edit,editToken:sold.editToken},entry(4),now),{status:404});
  await assert.rejects(editKVConsignment(store(),current,withdraw,entry(4),now),{status:404});
  const updated=await editKVConsignment(store(),current,edit,entry(5),now);
  await editKVConsignment(KV,current,edit,entry(6),now); // 旧版并发完成，同一毫秒。
  assert.equal((await view()).find(r=>r.id===edit.id).entry.priceMin,5);
  await Promise.all([withdrawKVConsignment(store(),current,late),editKVConsignment(store(),current,late,entry(4),now)]);
  await markKVSoldOut(store(),current,mark.id);
  assert.equal(keys.size,size+1);
  for (const price of [2,7]) {
    const rows=[withdraw,sold,late,mark].map(({editToken,...row})=>({...row,entry:entry(price)}));
    await saveSnapshot(DB,'consignments',period,Date.parse(resetAt),JSON.stringify(rows));
    assert.deepEqual(await view(),[updated]);
  }
  assert.doesNotMatch(JSON.stringify(await view()),/editToken|hash/);
  assert.ok(reads.some(p=>p.startsWith('market:consignments:sold-out:')));
  await withdrawKVConsignment(store(),current,edit);
  await assert.rejects(editKVConsignment(store(),current,edit,entry(9),now),{status:404});
  assert.deepEqual(await view(),[]);
});

test('寄售 all 共用当期公开快照，合并玩家数据，排除售罄、撤销、跨期和管理字段', async t => {
  const {ctx, DB, KV, store} = fixture(t);
  const cache = edgeCache(t);
  const current = shopPeriod();
  const {period, resetAt} = current;
  const itemId = consignmentCatalog.find(item => item.category === DEFAULT_CONSIGNMENT_CATEGORY).id;
  const offer = {...entry(2), itemId, sizeTag:null, privateNote:'secret'};
  const owner = {...profile, session:'secret'};
  const [withdrawn, legacy] = await publishKVConsignments(KV, current, owner, [offer, offer], now);
  await withdrawKVConsignment(KV, current, withdrawn);
  const [sold, local] = await publishKVConsignments(store(), current, owner, [offer, offer], now);
  await markKVSoldOut(store(), current, sold.id);
  const rows = Array.from({length:205}, (_, i) => ({...local, id:String(i).padStart(16,'0'),
    hash:'secret', updatedAt:now-i-1, createdAt:now-300}));
  await saveSnapshot(DB, 'consignments', period, Date.parse(resetAt), JSON.stringify([
    ...rows, withdrawn, sold, {...legacy, entry:entry(7)}, {...local, id:'x'.repeat(16), period:'2000-01-01'},
  ]));
  const read = async (query = '', status = 200) => {
    const res = await consignments({...ctx, request:new Request('https://market.test/api/market/consignments' + query)});
    assert.equal(res.status, status);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    return res.json();
  };
  const first = await read();
  const all = await read('?view=all');
  assert.deepEqual(Object.keys(all).sort(), ['listings','now','period','resetAt']);
  assert.deepEqual(first, {...current, now:new Date(now).toISOString(), listings:all.listings.slice(0,200)});
  assert.deepEqual(all.listings.map(r=>r.id), [legacy.id,local.id].sort().reverse().concat(rows.map(r=>r.id)));
  assert.doesNotMatch(JSON.stringify(all), /editToken|hash|secret|session|privateNote/);
  assert.equal(cache.size, 1);
  assert.doesNotMatch(await [...cache.values()][0].clone().text(), /editToken|hash|secret|session|privateNote/);
  const {groups,preview} = await read('?view=index&preview=1');
  assert.equal(groups[0].count, 207);
  assert.deepEqual(preview[0].listings, all.listings.slice(0,5));
  const query = `?view=quotes&groups=${itemId}::0&cursor=${preview[0].nextCursor}`;
  assert.deepEqual((await read(query)).groups[0].listings, all.listings.slice(5,20));
  assert.equal((await read('?view=invalid',400)).error.field, 'view');
  t.mock.timers.setTime(Date.parse(resetAt));
  assert.deepEqual((await read('?view=all')).listings, []);
  assert.equal((await read(query,409)).error.code, 'PERIOD_CHANGED');
});

test('三频道手动刷新共用各自的 5 秒保护，更新普通 60 秒缓存，不按视图或搜索词分裂', async t => {
  const {ctx,DB} = fixture(t);
  const cache = edgeCache(t);
  const snapshots = t.mock.method(D1Market.prototype, 'snapshot');
  for (const channel of ['shop','crops','consignments']) {
    const {period,resetAt} = channel === 'crops' ? cropPeriod() : shopPeriod();
    const read = async query => {
      const request = new Request(`https://market.test/api/market/${channel}?${query}`);
      const data = channel === 'consignments' ? await (await consignments({...ctx,request})).json()
        : await readKvRanked({...ctx,request}, channel);
      return (data.listings ?? data.posts).length;
    };
    const start = snapshots.mock.callCount();
    assert.equal(await read(''), 0);
    const post = {period, profile, id:'a'.repeat(16), createdAt:now, updatedAt:now,
      items:[{itemId:1,updatedAt:now}], entries:[{cropId:1,price:2,updatedAt:now}]};
    if (channel === 'shop') delete post.entries;
    if (channel === 'crops') delete post.items;
    const snapshot = channel === 'consignments' ? [{...post,entry:entry(2)}] : {posts:[post],totals:{items:1,posts:1}};
    await saveSnapshot(DB,channel,period,Date.parse(resetAt),JSON.stringify(snapshot));
    assert.equal(await read('fresh=0'), 0);
    const view = channel === 'shop' ? 'view=page&page=1' : channel === 'consignments' ? 'view=all' : '';
    assert.equal(await read('fresh=1&'+view), 1);
    assert.equal(await read(''), 1);
    t.mock.timers.tick(4999);
    assert.equal(await read('fresh=1&q=private'), 1);
    assert.equal(snapshots.mock.callCount()-start, 2);
    t.mock.timers.tick(1);
    assert.equal(await read('fresh=1'), 1);
    assert.equal(snapshots.mock.callCount()-start, 3);
    t.mock.timers.tick(59999);
    await read('');
    assert.equal(snapshots.mock.callCount()-start, 3);
    t.mock.timers.tick(1);
    await read('');
    assert.equal(snapshots.mock.callCount()-start, 4);
  }
  assert.equal(cache.size,3);
  assert.ok([...cache.keys()].every(key=>!key.includes('?')));
});

test('并发刷新复用有效榜单，慢读和失效前的请求不回填旧缓存', async t => {
  const {ctx} = fixture(t);
  const cache = edgeCache(t);
  const fresh = {...ctx, request:new Request(ctx.request.url+'?fresh=1')};
  const read = (context,load) => marketView(context,'shop','today',load);
  const started = Promise.withResolvers(), slow = Promise.withResolvers();
  const old = read(ctx, () => { started.resolve(); return slow.promise; });
  await started.promise;
  assert.equal(await read(fresh,async()=>1), 1);
  slow.resolve(0);
  await old;
  assert.equal(await read(ctx,assert.fail), 1);
  t.mock.timers.tick(5000);
  const loading = Promise.withResolvers(), next = Promise.withResolvers();
  const update = read(fresh, () => { loading.resolve(); return next.promise; });
  await loading.promise;
  assert.equal(await read(fresh,assert.fail), 1);
  await clearMarketView(ctx,'shop','today');
  next.resolve(2);
  await update;
  assert.equal(cache.size,0);
  await assert.rejects(read(fresh, async()=>{throw Error('unavailable')}));
  assert.equal(await read(fresh,async()=>3), 3);
  t.mock.timers.tick(5000);
  t.mock.method(cache, 'set', () => { throw Error('too large'); });
  assert.equal(await read(fresh,async()=>4), 4);
  assert.equal(cache.size,0);
});
