import test from 'node:test';
import assert from 'node:assert/strict';
import { marketRead, snapshot, invalidateMarkets } from '../src/shared/market-cache.ts';

const server = Date.parse('2026-11-30T03:00:00Z');
const list = (price, span = 120000) => ({ now: new Date(server).toISOString(), resetAt: new Date(server + span).toISOString(), price });

test('微信市场并发去重、10 秒内复用、后台刷新和 60 秒上限', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: server + 500000 });
  invalidateMarkets();
  let count = 0;
  const get = () => marketRead('shop', async () => list(++count));
  await Promise.all([get(), get()]);
  t.mock.timers.tick(5000);
  assert.equal(Date.parse((await get()).now), server + 5000);
  assert.equal(count, 1);
  t.mock.timers.tick(5100);
  assert.equal(snapshot('shop').price, 1);
  assert.equal((await get()).price, 2);
  t.mock.timers.tick(60000);
  assert.equal(snapshot('shop'), undefined);
});

test('强制刷新和写操作淘汰旧请求，失败后可以重试', async () => {
  invalidateMarkets();
  const old = Promise.withResolvers();
  const late = marketRead('crops', () => old.promise);
  await marketRead('crops', async () => list(44), true);
  old.resolve(list(31));
  await late;
  assert.equal(snapshot('crops').price, 44);
  const writing = marketRead('crops', async () => list(18), true);
  invalidateMarkets();
  await writing;
  assert.equal(snapshot('crops'), undefined);
  await assert.rejects(marketRead('crops', async () => { throw new Error('offline'); }));
  assert.equal((await marketRead('crops', async () => list(8))).price, 8);
});

test('寄售报价跟随分组的更新时间与换期时间', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: server - 99999 });
  invalidateMarkets();
  const index = () => marketRead('index', async () => list(1, 8000), true);
  const quotes = () => marketRead('index#quotes', async () => ({ groups: [1] }), false, 'index');
  await index(); await quotes();
  assert.equal(snapshot('index#quotes').groups.length, 1);
  await index();
  assert.equal(snapshot('index#quotes'), undefined);
  await quotes();
  t.mock.timers.tick(8000);
  assert.equal(snapshot('index'), undefined);
  assert.equal(snapshot('index#quotes'), undefined);
});
