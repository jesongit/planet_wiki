import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { cropPeriod, shopPeriod } from '../functions/_lib/period.ts';
import { resetCatalogCache } from '../functions/_lib/catalog.ts';
import { sha256Hex } from '../functions/_lib/crypto.ts';
import { saveSnapshot, snapshotDigest } from '../functions/_lib/market-d1.ts';
import { playerPrefix, requireMarketKV } from '../functions/_lib/market-kv.ts';
import { readKvRanked, writeKvRanked } from '../functions/_lib/kv-ranked.ts';
import { editKVConsignment, kvConsignmentView, markKVSoldOut, publishKVConsignments, withdrawKVConsignment } from '../functions/_lib/kv-consignments.ts';

const profile = { uid:'1', starCode:'', nick:'谷民' };
const entry = price => ({ itemId:1, shiny:false, priceMin:price, priceMax:price });
const now = Date.parse('2027-01-02T16:00:00+08:00'); // 发布延后仍按实际切换时间换期。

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
