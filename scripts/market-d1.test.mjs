import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { D1Market, saveSnapshot } from '../functions/_lib/market-d1.ts';
import { requireMarketKV } from '../functions/_lib/market-kv.ts';
import { publishKVConsignments, kvConsignmentView, markKVSoldOut } from '../functions/_lib/kv-consignments.ts';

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
