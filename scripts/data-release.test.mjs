import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { calculatorRows } from '../apps/uni/src/shared/cooking-calculator.ts';
import { estimateCookingValue } from '../src/lib/cooking-value.ts';

const root = '/data/manifest.json';
const hooks = registerHooks({ resolve(name, context, next) {
  if (context.parentURL?.includes('/apps/uni/src/shared/')) {
    if (name === './http') return { url: 'data:text/javascript,export const fetchJson=path=>globalThis.requestRelease(path)', shortCircuit: true };
    if (name === './performance' || name === './data-cache') return next(name + '.ts', context);
  }
  return next(name, context);
} });
test.after(() => { hooks.deregister(); delete globalThis.requestRelease; });
let session = 0;
async function start(request) {
  const calls = [];
  globalThis.requestRelease = async path => { calls.push(path); return request(path); };
  const api = await import(`../apps/uni/src/shared/data.ts?release=${++session}`);
  return { api, calls };
}
function manifest(version) {
  const hash = version.repeat(10);
  const files = { home: 'home.json', furnitureIndex: 'index.json', furnitureSets: 'sets.json',
    furnitureChunks: ['card.json'], appearanceChunks: [], cookingCalculator: 'dish.json' };
  const fileHashes = Object.fromEntries(Object.values(files).flat().map((name, i) => [name, version.repeat(63) + i]));
  return { schemaVersion: 1, dataVersion: version, hash, basePath: `/data/v/${hash}`, cookingSplitPrices: true, files, fileHashes };
}
const a = manifest('a'), b = manifest('b');
const expired = root + '?expired=' + a.hash;
const split = root + '?cookingSplitPrices=1';
const missing = path => { throw new Error('HTTP 404 · ' + path); };

// 执行真实页面加载回调，省去与价格无关的模板和筛选器。
async function openDish(api) {
  const page = readFileSync(new URL('../apps/uni/src/pages/guides/cooking-value.vue', import.meta.url), 'utf8');
  const source = page.slice(page.indexOf('async function loadDishes'), page.indexOf('</script>'));
  const rows = {}, bonuses = {}, status = {};
  await runInNewContext(stripTypeScriptTypes(source), { ...api, calculatorRows, rows, bonuses, status,
    keyword: {}, onLoad: callback => callback({}), pageOptions: () => ({}), isCollected: () => false });
  return { rows: rows.value, bonuses: bonuses.value, status: status.value };
}

test('无计算表旧清单只更新一次，肉饼蒸蛋一星按成本 20、售价 4、利润 -16 展示', async () => {
  const old = { ...a, files: { ...a.files } };
  delete old.cookingSplitPrices;
  delete old.files.cookingCalculator;
  const table = { proficiencyBonuses: [0], recipes: [{ name: '肉饼蒸蛋', slots: [{ group: 0 }, { group: 1 }] }],
    optionGroups: [[0], [1]], options: ['肉', '蛋'].map(name => ({ name, cost: 10, baseValue: 2 })) };
  for (const next of [old, b, null]) {
    const { api, calls } = await start(path => {
      if (path === root) return old;
      if (path === split && next) return next;
      if (path === b.basePath + '/dish.json') return table;
      return missing(path);
    });
    await api.loadCookingCalculator({ prefetch: true });
    const [page] = await Promise.all([openDish(api), openDish(api)]);
    if (next === b) {
      assert.equal(page.status, '');
      const dish = page.rows.find(row => row.name === '肉饼蒸蛋');
      const { cost, price, profit } = estimateCookingValue(10, dish.slots.map(slot => slot.options[0]), page.bonuses[0]);
      assert.deepEqual([cost, price, profit], [20, 4, -16]);
      assert.deepEqual(calls, [root, split, b.basePath + '/dish.json']);
    } else {
      assert.match(page.status, /无法计算利润/);
      assert.equal(page.rows, undefined);
      assert.deepEqual(calls, [root, split]);
    }
  }
});

for (const pwa of [false, true]) test(`H5 ${pwa ? '有' : '无'} PWA，旧版下线后并发切换整组，分片和索引一致`, async () => {
  let current = a;
  const { api, calls } = await start(path => {
    if (path === root) return pwa ? a : current;
    if (path === expired) return current;
    if (path.startsWith(current.basePath + '/')) return [{ id: current.dataVersion }];
    return missing(path);
  });
  await api.loadManifest();
  await api.loadVersionedData('furnitureIndex', { prefetch: true });
  current = b;
  const [sets] = await Promise.all([api.loadVersionedData('furnitureSets'), api.loadVersionedData('furnitureSets')]);
  const index = await api.loadVersionedData('furnitureIndex');
  const card = await api.loadChunk('furniture', 0);
  assert.deepEqual(sets, [{ id: 'b' }]);
  assert.deepEqual(sets, index);
  assert.deepEqual(index, card);
  assert.equal(calls.filter(path => path === expired).length, 1);
  assert.equal(calls.filter(path => path === b.basePath + '/sets.json').length, 1);
});

test('回退请求未完成时旧套装先显示，迟到的新版索引不会替换已显示的版本', async () => {
  const downloading = Promise.withResolvers();
  const pending = Promise.withResolvers();
  const { api, calls } = await start(path => {
    if (path === root) return a;
    if (path === expired) return b;
    if (path === a.basePath + '/sets.json') return [{ id: 'a' }];
    if (path === b.basePath + '/index.json') {
      downloading.resolve();
      return pending.promise;
    }
    return missing(path);
  });
  const index = api.loadVersionedData('furnitureIndex');
  await downloading.promise;
  assert.deepEqual(await api.loadVersionedData('furnitureSets'), [{ id: 'a' }]);
  pending.resolve([{ id: 'b' }]);
  await assert.rejects(index, /重新打开/);
  assert.equal(calls.filter(path => path === a.basePath + '/index.json').length, 1);
});

test('PWA 源码允许两个刷新 URL 绕过原清单缓存', () => {
  const events = {}, origin = 'https://wiki.test';
  const self = { location: { origin }, addEventListener(name, fn) { events[name] = fn; } };
  runInNewContext(readFileSync(new URL('./pwa-worker.js', import.meta.url), 'utf8'), {
    self, URL, VERSION: 'a', CONFIG: { data: [], hashes: { [root]: 'old' } },
  });
  for (const path of [expired, split]) {
    events.fetch({ request: new Request(origin + path), respondWith() { assert.fail(path); } });
  }
});

test('已交付索引只允许同摘要卡片，变更或无摘要均要求重新加载', async () => {
  for (const match of [true, false, undefined]) {
    const next = manifest('b');
    if (match) next.fileHashes['card.json'] = a.fileHashes['card.json'];
    if (match === undefined) delete next.fileHashes;
    const { api, calls } = await start(path => {
      if (path === root) return a;
      if (path === expired) return next;
      if ([a.basePath + '/index.json', b.basePath + '/card.json'].includes(path)) return [{ id: 'a' }];
      return missing(path);
    });
    const index = await api.loadVersionedData('furnitureIndex');
    if (match) assert.deepEqual(await api.loadChunk('furniture', 0), index);
    else {
      await assert.rejects(api.loadChunk('furniture', 0), error => /重新打开页面/.test(api.catalogError(error, '失败')));
      assert.ok(!calls.includes(b.basePath + '/card.json'));
    }
    await assert.rejects(api.loadVersionedData('furnitureSets'), /重新打开/);
    assert.equal(calls.filter(path => path === expired).length, 1);
    assert.equal(await api.loadVersionedData('furnitureIndex'), index);
  }
});

test('离线和服务器错误直接失败，旧清单 410 只刷新一次，内存命中继续可用', async () => {
  for (const message of ['offline', 'HTTP 500', 'HTTP 410']) {
    const { api, calls } = await start(path => {
      if (path === root || path === expired) return a;
      if (path.endsWith('/home.json')) return { season: 'a' };
      throw new Error(message);
    });
    const home = await api.loadVersionedData('home');
    for (const key of ['furnitureIndex', 'furnitureSets']) await assert.rejects(api.loadVersionedData(key), { message });
    assert.equal(calls.filter(path => path === expired).length, Number(message === 'HTTP 410'));
    assert.equal(await api.loadVersionedData('home'), home);
  }
});
