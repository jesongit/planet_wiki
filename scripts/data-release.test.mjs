import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { deflateRawSync } from 'node:zlib';
import { iconPath } from '../src/lib/icon-path.ts';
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

test('无计算表旧清单只更新一次，肉饼蒸蛋一星按成本 20、售价 4、利润 -16 计算', async () => {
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
    const [data, concurrent] = await Promise.all([api.loadCookingCalculator(), api.loadCookingCalculator()]);
    assert.deepEqual(data, concurrent);
    if (next === b) {
      const dish = calculatorRows(data).find(row => row.name === '肉饼蒸蛋');
      const { cost, price, profit } = estimateCookingValue(10, dish.slots.map(slot => slot.options[0]), data.proficiencyBonuses[0]);
      assert.deepEqual([cost, price, profit], [20, 4, -16]);
      assert.deepEqual(calls, [root, split, b.basePath + '/dish.json']);
    } else {
      assert.equal(data, undefined);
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

for (const key of ['fieldSeason', 'fieldUses', 'fieldRecorder', 'fieldFriends']) test(`微信 ${key} 在旧清单缺专题时使用本地快照，新版摘要变化时读取线上新内容`, async t => {
  const name = `field/${key.slice(5).toLowerCase()}.json`;
  const bundled = manifest('c');
  bundled.files[key] = name;
  bundled.fileHashes[name] = 'd'.repeat(64);
  globalThis.uni = { base64ToArrayBuffer: value => Uint8Array.from(Buffer.from(value, 'base64')).buffer };
  t.after(() => { delete globalThis.__WIKI_STARTER__; delete globalThis.uni; });
  for (const upgraded of [false, true]) {
    const compressed = { [name]: deflateRawSync('{"source":"local"}').toString('base64') };
    globalThis.__WIKI_STARTER__ = { manifest: bundled, compressed: key === 'fieldFriends' ? {} : compressed, compatible: [] };
    const live = manifest('b');
    if (upgraded) {
      live.files[key] = name;
      live.fileHashes[name] = 'e'.repeat(64);
    }
    const { api, calls } = await start(path => {
      if (path === root) return live;
      if (upgraded && path === `${live.basePath}/${name}`) return { source: 'live' };
      return missing(path);
    });
    await api.loadManifest();
    await new Promise(resolve => setImmediate(resolve));
    if (key === 'fieldFriends') api.registerFieldData(compressed);
    assert.deepEqual(await api.loadVersionedData(key), { source: upgraded ? 'live' : 'local' });
    assert.deepEqual(calls, upgraded ? [root, `${live.basePath}/${name}`] : [root]);
  }
});

test('友邻分包按需注册来信，旧清单、磁盘启动、断网及新版切换不污染旧缓存', async t => {
  const file = 'field/friends.json';
  const expected = JSON.parse(readFileSync(`public/data/${file}`));
  const bytes = JSON.stringify(expected);
  const replacement = { source: 'new' };
  const local = manifest('c');
  local.files.fieldFriends = file;
  local.fileHashes[file] = createHash('sha256').update(bytes).digest('hex');
  globalThis.__NEIGHBORS_STARTER__ = { [file]: deflateRawSync(bytes).toString('base64') };
  const redirect = registerHooks({ resolve(name, context, next) {
    if (context.parentURL?.includes('/pages/neighbors/data.ts') && name === '../../shared/data') {
      return next(`../../shared/data.ts?release=${session}`, context);
    }
    return next(name, context);
  } });
  t.after(() => {
    redirect.deregister();
    delete globalThis.__NEIGHBORS_STARTER__; delete globalThis.__WIKI_STARTER__;
    delete globalThis.uni; delete globalThis.wx;
  });
  for (const cached of [false, true]) for (const mode of ['offline', 'old', 'same', 'changed']) {
    const old = manifest('a'), live = manifest('b');
    const changed = mode === 'changed';
    if (changed || mode === 'same') {
      live.files.fieldFriends = file;
      live.fileHashes[file] = changed ? createHash('sha256').update(JSON.stringify(replacement)).digest('hex') : local.fileHashes[file];
    }
    const writes = [];
    globalThis.__WIKI_STARTER__ = { manifest: local, compatible: [], compressed: {} };
    globalThis.wx = { env: { USER_DATA_PATH: '/mock' } };
    globalThis.uni = {
      base64ToArrayBuffer: value => Uint8Array.from(Buffer.from(value, 'base64')).buffer,
      getNetworkType: ({ success }) => success({ networkType: mode === 'offline' ? 'none' : 'wifi' }),
      getFileSystemManager: () => ({
        mkdirSync() {},
        stat: ({ success }) => success({ stats: cached ? [{ path: '/manifest.json', stats: { size: 1, lastAccessedTime: 1 } }] : [] }),
        readFile: ({ success }) => success({ data: JSON.stringify({ current: old }) }),
        writeFile: ({ data, success }) => { writes.push(JSON.parse(data)); success({}); }, renameSync() {},
      }),
    };
    const { api, calls } = await start(path => {
      if (mode === 'offline') throw new Error('offline');
      if (path === root) return live;
      if (changed && path === `${live.basePath}/${file}`) return replacement;
      return missing(path);
    });
    const current = await api.loadManifest();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(current.hash, cached ? old.hash : local.hash);
    assert.ok(!globalThis.__WIKI_STARTER__.compressed[file]);
    const neighbors = await import(`../apps/uni/src/pages/neighbors/data.ts?release=${session}`);
    assert.equal(neighbors.loadVersionedData, api.loadVersionedData);
    assert.deepEqual(calls, [root]);
    const [first, again] = await Promise.all([neighbors.loadVersionedData('fieldFriends'), api.loadVersionedData('fieldFriends')]);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(first, again);
    assert.deepEqual(first, changed ? replacement : expected);
    assert.deepEqual(calls, changed ? [root, `${live.basePath}/${file}`] : [root]);
    assert.deepEqual(writes, mode === 'offline' ? [] : changed ? [{ current: live }, replacement] : [{ current: live }]);
    if (cached) assert.deepEqual(current, old);
  }
});

test('微信商店、培育、烹饪和友邻分享可独立注册，缺字段与离线使用包内表，新版走真实摘要和地址', async t => {
  const { splitCatalogStarter } = await import('../apps/uni/scripts/starter-data.mjs');
  const local = manifest('c');
  const dishes = [11, 12].map(productId => ({ productId, ingredients: [{ group: 0 }] }));
  const prefs = { like: [{ href: '/cooking/#recipe-1', id: 11 }], dislike: [] };
  const rows = { shop: { products: [1] }, cultivation: [2], cookingValue: { price: 3 },
    cookingIndex: { recipes: dishes, groups: [[{ name: '苹果' }]] }, neighbors: [{ prefs }], neighborsIndex: [{ prefs }] };
  const contents = new Map();
  for (const [key, data] of Object.entries(rows)) {
    const name = local.files[key] = `${key}.json`;
    contents.set(name, JSON.stringify(data));
    local.fileHashes[name] = createHash('sha256').update(contents.get(name)).digest('hex');
  }
  const packages = splitCatalogStarter(local, contents);
  const redirect = registerHooks({ resolve(name, context, next) {
    if (context.parentURL?.includes('/pages/') && name === '../../shared/data') return next(`../../shared/data.ts?release=${session}`, context);
    return next(name, context);
  } });
  const enter = pkg => import(`../apps/uni/src/pages/${pkg}/data.ts?release=${session}`);
  globalThis.uni = { base64ToArrayBuffer: value => Uint8Array.from(Buffer.from(value, 'base64')).buffer };
  for (const [pkg, data] of Object.entries(packages)) globalThis[`__${pkg.toUpperCase()}_STARTER__`] = data;
  t.after(() => {
    redirect.deregister(); delete globalThis.uni; delete globalThis.__WIKI_STARTER__;
    for (const pkg of Object.keys(packages)) delete globalThis[`__${pkg.toUpperCase()}_STARTER__`];
  });
  const legacy = manifest('a');
  legacy.files.cooking = local.files.cooking = 'cooking.json';
  legacy.fileHashes['cooking.json'] = local.fileHashes['cooking.json'] = 'e'.repeat(64);
  globalThis.__WIKI_STARTER__ = { manifest: local, compatible: [legacy.hash], compressed: {} };
  const legacySession = await start(path => {
    if (path === root) return legacy;
    if (path === `${legacy.basePath}/cooking.json`) return { recipes: [{ productId: 12, name: '旧版' }] };
    return missing(path);
  });
  await enter('neighbors');
  assert.equal((await legacySession.api.loadGiftRecipe(12)).name, '旧版');
  assert.deepEqual(legacySession.calls, [root, `${legacy.basePath}/cooking.json`]);
  for (const mode of ['offline', 'old', 'same', 'updated']) {
    const live = mode === 'old' ? manifest('a') : structuredClone(local);
    live.hash = 'b'.repeat(10); live.basePath = `/data/v/${live.hash}`;
    if (mode === 'updated') for (const name of contents.keys()) live.fileHashes[name] = createHash('sha256').update(name).digest('hex');
    const compressed = {};
    globalThis.__WIKI_STARTER__ = { manifest: local, compatible: [], compressed };
    const { api, calls } = await start(path => {
      if (mode === 'offline') throw new Error('offline');
      if (path === root) return live;
      if (mode === 'updated' && path.startsWith(`${live.basePath}/`)) return path.endsWith('cookingIndex.json')
        ? { recipes: [{ productId: 11, name: '新版' }, { productId: 12 }] } : { updated: true };
      return missing(path);
    });
    await api.loadManifest(); await new Promise(resolve => setImmediate(resolve));
    await enter('neighbors');
    assert.deepEqual(Object.keys(compressed), ['gift-recipes.json']);
    const gift = await api.loadGiftRecipe(11);
    if (mode === 'updated') assert.equal(gift.name, '新版');
    else assert.equal(gift.ingredients[0].options[0].name, '苹果');
    for (const [pkg, key] of [['gardening', 'cultivation'], ['shop', 'shop'], ['cooking', 'cookingValue']]) {
      assert.ok(!compressed[local.files[key]]);
      const entry = await enter(pkg);
      assert.equal(entry.loadVersionedData, api.loadVersionedData);
      assert.deepEqual(await entry.loadVersionedData(key), mode === 'updated' ? { updated: true } : rows[key]);
    }
    assert.equal((await api.loadVersionedData('cooking')).recipes.length, 2);
    assert.equal((await api.loadGiftRecipe(12)).productId, 12);
    assert.deepEqual(calls, mode === 'updated' ? [root, ...['cookingIndex', 'cultivation', 'shop', 'cookingValue'].map(k => `${live.basePath}/${k}.json`)] : [root]);
  }
});

test('微信娱乐用具在旧站和断网旧缓存中首开，保留远端搜索结果并仅在内存补全缺失类别', async t => {
  const { entertainmentSearch } = await import('../apps/uni/scripts/starter-data.mjs');
  const file = 'entertainment.json', search = 'search-index.json';
  const local = manifest('c');
  Object.assign(local.files, { entertainment: file, searchIndex: search });
  const rows = [{ id: 90053, name: '优美比波' }];
  const page = { kind: 'page', href: '/entertainment/', name: '娱乐用具' };
  const item = { ...rows[0], kind: 'entertainment', aliases: '优美波比', href: '/entertainment/#catalog-90053' };
  const existing = { kind: 'recipe', id: 1001, name: '旧索引' };
  const compressed = { [file]: deflateRawSync(JSON.stringify(rows)).toString('base64'),
    'entertainment-search.json': entertainmentSearch(JSON.stringify([existing, item, page])) };
  globalThis.__WIKI_STARTER__ = { manifest: local, compatible: [], compressed };
  t.after(() => { delete globalThis.__WIKI_STARTER__; delete globalThis.wx; delete globalThis.uni; });
  for (const mode of ['old', 'cached', 'same', 'changed']) {
    const live = manifest('a');
    live.files.searchIndex = search;
    const changed = mode === 'changed', cached = mode === 'cached';
    const remote = [{ id: 90053, name: '新版物品' }];
    const index = Object.freeze(changed ? [existing, { ...item, ...remote[0] }, page] : cached ? [existing, page] : [existing]);
    const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
    local.fileHashes[file] = digest(rows);
    local.fileHashes[search] = digest([existing, item, page]);
    live.fileHashes[search] = digest(index);
    if (changed || mode === 'same') {
      live.files.entertainment = file;
      live.fileHashes[file] = changed ? digest(remote) : digest(rows);
    }
    const writes = [];
    if (cached) globalThis.wx = { env: { USER_DATA_PATH: '/mock' } };
    else delete globalThis.wx;
    globalThis.uni = {
      base64ToArrayBuffer: value => Uint8Array.from(Buffer.from(value, 'base64')).buffer,
      getFileSystemManager: () => ({ mkdirSync() {},
        stat: ({ success }) => success({ stats: ['/manifest.json', `/${digest(index)}.json`].map(path => ({ path, stats: { size: 1, lastAccessedTime: 1 } })) }),
        readFile: ({ filePath, success }) => success({ data: JSON.stringify(filePath.endsWith('/manifest.json') ? { current: live } : index) }),
        writeFile: ({ data, success }) => { writes.push(data); success({}); }, renameSync() {},
      }),
    };
    const { api, calls } = await start(path => {
      if (cached) throw new Error('offline');
      if (path === root) return live;
      if (path === `${live.basePath}/${search}`) return index;
      if (changed && path === `${live.basePath}/${file}`) return remote;
      return missing(path);
    });
    await api.loadManifest();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(await api.loadVersionedData('entertainment'), changed ? remote : rows);
    const result = await api.loadVersionedData('searchIndex');
    assert.equal(result, await api.loadVersionedData('searchIndex'));
    assert.deepEqual(result, changed ? index : cached ? [existing, page, item] : [existing, item, page]);
    assert.deepEqual(calls, [root, ...changed ? [`${live.basePath}/${file}`] : [], ...cached ? [] : [`${live.basePath}/${search}`]]);
    assert.deepEqual(writes, []);
  }
});

test('微信旧清单仅存元数据或冷启动，换季预览、动物索引与专题共用内置版本，拒绝混用旧详情', async t => {
  const encode = value => deflateRawSync(JSON.stringify(value)).toString('base64');
  const local = manifest('c');
  Object.assign(local.files, { creaturesIndex: 'creatures-index.json', creatures: 'creatures.json' });
  for (const [i, name] of ['creatures-index.json', 'creatures.json'].entries()) local.fileHashes[name] = 'd'.repeat(63) + i;
  const inline = ['fieldCooking', 'fieldHomes', 'fieldHair', 'fieldUses', 'fieldSeason', 'fieldRecorder'];
  for (const [index, key] of inline.entries()) {
    const name = `field/${key.slice(5).toLowerCase()}.json`;
    local.files[key] = name;
    local.fileHashes[name] = 'e'.repeat(63) + index;
  }
  const preview = { leaving: { 夏季: [41001] } };
  const fish = [{ id: 41001, name: '三色锦鲤' }];
  t.after(() => { delete globalThis.uni; delete globalThis.wx; delete globalThis.__WIKI_STARTER__; });
  for (const cached of [false, true]) for (const online of [false, true]) for (const hashes of [false, true]) {
    const old = manifest('a');
    Object.assign(old.files, { creaturesIndex: 'creatures-index.json', creatures: 'creatures.json' });
    old.fileHashes['creatures-index.json'] = 'e'.repeat(64);
    old.fileHashes['creatures.json'] = 'f'.repeat(64);
    if (!hashes) delete old.fileHashes;
    globalThis.__WIKI_STARTER__ = { manifest: local, compatible: [], compressed: {
      'home.json': encode({ seasonPreview: preview }), 'creatures-index.json': encode(fish),
      ...Object.fromEntries(inline.map(key => [local.files[key], encode(key === 'fieldSeason' ? preview : { key })])),
    } };
    globalThis.wx = { env: { USER_DATA_PATH: '/mock' } };
    globalThis.uni = {
      base64ToArrayBuffer: value => Uint8Array.from(Buffer.from(value, 'base64')).buffer,
      getFileSystemManager: () => ({
        mkdirSync() {},
        stat: ({ success }) => success({ stats: cached ? [{ path: '/manifest.json', stats: { size: 500, lastAccessedTime: 1 } }] : [] }),
        readFile: ({ success }) => success({ data: JSON.stringify({ current: old }) }),
        writeFile: ({ success }) => success({}), renameSync() {},
      }),
    };
    const { api, calls } = await start(path => {
      if (online && path === root) return old;
      throw new Error('offline');
    });
    const current = await api.loadManifest();
    assert.equal(current.hash, cached ? old.hash : local.hash);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual((await api.loadVersionedData('home')).seasonPreview, preview);
    assert.deepEqual(await api.loadListData('creatures'), fish);
    // 任意原页均可在 field 分包加载前独立读取需要的专题，迟到的分包不能覆盖主包。
    for (const key of inline) assert.deepEqual(await api.loadVersionedData(key), key === 'fieldSeason' ? preview : { key });
    const original = { ...globalThis.__WIKI_STARTER__.compressed };
    api.registerFieldData(Object.fromEntries(inline.map(key => [local.files[key], encode({ stale: true })])));
    assert.deepEqual(globalThis.__WIKI_STARTER__.compressed, original);
    assert.deepEqual(await api.loadVersionedData('fieldSeason'), preview);
    assert.deepEqual(calls, [root]);
    if (online) await assert.rejects(api.loadVersionedData('creatures'), /重新打开/);
    assert.deepEqual(calls, [root]);
  }
});

test('微信动物详情只从已核准的原始正文与增量还原，列表进入和直接进入同版', async t => {
  const pack = value => deflateRawSync(JSON.stringify(value)).toString('base64');
  const hash = rows => createHash('sha256').update(JSON.stringify(rows)).digest('hex');
  const base = [{ id: 41001, name: '三色锦鲤🐟', codex: { a: 2 } }, { id: 4 }];
  const result = [{ id: 41001, name: '三色锦鲤🐟', fishPrice: 35, hasUses: true, hasAppraisal: true, codex: { a: 2 } }, { id: 4, hasUses: false }];
  const file = 'creatures.json', index = 'creatures-index.json';
  const local = manifest('b');
  Object.assign(local.files, { creatures: file, creaturesIndex: index });
  Object.assign(local.fileHashes, { [file]: hash(result), [index]: hash([{ id: 41001 }]) });
  globalThis.uni = { base64ToArrayBuffer: value => Uint8Array.from(Buffer.from(value, 'base64')).buffer };
  t.after(() => { delete globalThis.uni; delete globalThis.__WIKI_STARTER__; });
  for (const direct of [true, false]) for (const problem of ['', 'other', 'noDigest', 'id', 'body', 'wrongValue']) {
    const old = manifest('a');
    old.files.creatures = file;
    old.fileHashes[file] = problem === 'other' ? 'a'.repeat(64) : hash(base);
    if (problem === 'noDigest') delete old.fileHashes;
    const delta = [[problem === 'id' ? 4 : 41001, problem === 'wrongValue' ? 36 : 35, 3], [4, null, 0]];
    globalThis.__WIKI_STARTER__ = { manifest: local, compatible: [], compressed: { [index]: pack([{ id: 41001 }]) },
      creaturePatch: { baseHash: hash(base), delta: pack(delta) } };
    const { api, calls } = await start(path => {
      if (path === root) return old;
      assert.equal(path, `${old.basePath}/${file}`);
      return problem === 'body' ? [...base, { id: 9 }] : base;
    });
    if (!direct) await api.loadListData('creatures');
    const task = api.loadVersionedData('creatures');
    if (problem) await assert.rejects(task, /重新打开/);
    else {
      const value = await task;
      assert.deepEqual(JSON.parse(JSON.stringify(value)), result);
      assert.equal(await api.loadVersionedData('creatures'), value);
      assert.ok(!('fishPrice' in base[0]));
    }
    assert.equal(calls.length, ['other', 'noDigest'].includes(problem) ? 1 : 2);
  }
});

test('微信友邻旧清单在首屏挂载后到达，首次列表和详情使用同一旧版本', async t => {
  const local = manifest('b'), old = manifest('a');
  const file = 'neighbors.json', index = 'neighbors-index.json';
  for (const m of [old, local]) {
    Object.assign(m.files, { neighbors: file, neighborsIndex: index });
    Object.assign(m.fileHashes, { [index]: m.hash[0].repeat(64), [file]: m.hash[0].repeat(63) + '9' });
  }
  globalThis.__WIKI_STARTER__ = { manifest: local, compatible: [], compressed: { [index]: deflateRawSync('[{"new":true}]').toString('base64') } };
  globalThis.uni = { base64ToArrayBuffer: value => Uint8Array.from(Buffer.from(value, 'base64')).buffer };
  t.after(() => { delete globalThis.uni; delete globalThis.__WIKI_STARTER__; });
  const { api, calls } = await start(path => path === root ? new Promise(resolve => setTimeout(() => resolve(old), 1250)) : [{ old: true }]);
  assert.deepEqual(await api.loadListData('neighbors'), [{ old: true }]);
  assert.deepEqual(await api.loadVersionedData('neighbors'), [{ old: true }]);
  assert.deepEqual(calls, [root, `${old.basePath}/${index}`, `${old.basePath}/${file}`]);
  const offline = await start(() => new Promise((_, reject) => setImmediate(() => reject(new Error('offline')))));
  assert.deepEqual(await offline.api.loadListData('neighbors'), [{ new: true }]);
  assert.deepEqual(offline.calls, [root]);
});

test('旧磁盘清单回退首页之后，迟到的新清单不会替换同次换季专题与动物列表', async t => {
  const local = manifest('c'), updated = manifest('d');
  const compressed = {};
  for (const [key, file, value] of [['fieldSeason', 'field/season.json', { season: 1 }], ['creaturesIndex', 'index-creatures.json', [{ id: 1 }]], ['home', 'home.json', { seasonPreview: 1 }]]) {
    for (const m of [local, updated]) {
      m.files[key] = file;
      m.fileHashes[file] = m.dataVersion.repeat(62) + String(file.length).padStart(2, '0');
    }
    compressed[file] = deflateRawSync(JSON.stringify(value)).toString('base64');
  }
  globalThis.__WIKI_STARTER__ = { manifest: local, compatible: [], compressed };
  globalThis.wx = { env: { USER_DATA_PATH: '/mock' } };
  globalThis.uni = {
    base64ToArrayBuffer: value => Uint8Array.from(Buffer.from(value, 'base64')).buffer,
    getFileSystemManager: () => ({ mkdirSync() {}, writeFile: ({ success }) => success({}), renameSync() {},
      stat: ({ success }) => success({ stats: [{ path: '/manifest.json', stats: { size: 1, lastAccessedTime: 1 } }] }),
      readFile: ({ success }) => success({ data: JSON.stringify({ current: a }) }),
    }),
  };
  t.after(() => { delete globalThis.uni; delete globalThis.wx; delete globalThis.__WIKI_STARTER__; });
  const pending = Promise.withResolvers();
  const { api, calls } = await start(path => path === root ? pending.promise : missing(path));
  assert.equal((await api.loadVersionedData('home')).seasonPreview, 1);
  pending.resolve(updated);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(await api.loadListData('creatures'), [{ id: 1 }]);
  assert.deepEqual(await api.loadVersionedData('fieldSeason'), { season: 1 });
  assert.deepEqual(calls, [root]);
});

for (const [key, file] of [['fieldSeason', 'field/season.json'], ['entertainment', 'entertainment.json']]) test(`旧清单缺 ${key} 时并发首屏只刷新一次，不请求不存在的文件`, async () => {
  for (const upgraded of [true, false]) {
    const next = manifest('b');
    next.files[key] = file;
    next.fileHashes[file] = 'c'.repeat(64);
    const pathName = `${next.basePath}/${file}`;
    const data = key === 'fieldSeason' ? { calendar: [] } : [{ id: 90053 }];
    const { api, calls } = await start(path => {
      if (path === root) return a;
      if (path === expired) return upgraded ? next : a;
      if (path === pathName) return data;
      return missing(path);
    });
    const task = Promise.all([api.loadVersionedData(key, { prefetch: true }), api.loadVersionedData(key)]);
    if (upgraded) {
      assert.deepEqual(await task, [data, data]);
      assert.deepEqual(calls, [root, expired, pathName]);
    } else {
      await assert.rejects(task, /重新打开/);
      assert.deepEqual(calls, [root, expired]);
    }
  }
});

test('H5 首次搜索遇到不含娱乐用具的旧 PWA 清单，更新后用新索引，断网保留旧索引', async () => {
  for (const online of [true, false]) {
    const old = manifest('a'), current = manifest('b');
    for (const m of [old, current]) {
      m.files.searchIndex = 'search-index.json';
      m.fileHashes[m.files.searchIndex] = m.dataVersion.repeat(64);
    }
    current.files.entertainment = 'entertainment.json';
    current.fileHashes[current.files.entertainment] = 'c'.repeat(64);
    const target = online ? current : old;
    const index = `${target.basePath}/${target.files.searchIndex}`;
    const { api, calls } = await start(path => {
      if (path === root) return old;
      if (path === expired && online) return current;
      if (path === index) return [{ id: target.hash }];
      return missing(path);
    });
    assert.deepEqual(await api.loadVersionedData('searchIndex'), [{ id: target.hash }]);
    await api.loadVersionedData('searchIndex');
    assert.deepEqual(calls, [root, expired, index]);
  }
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

test('下拉选项和已选图片保留资料路径，静态图只补一次前缀', () => {
  for (const level of ['standard', 'thumb', 'hd']) {
    const url = `/data/images/${level}/4/${'a'.repeat(64)}.webp`;
    assert.equal(iconPath(url), url);
  }
  const legacy = '/data/releases/12/assets/standalone/1.png';
  assert.equal(iconPath(legacy), legacy);
  for (const prefix of ['', '/', 'assets/', '/assets/']) {
    assert.equal(iconPath(prefix + 'standalone/1.png'), '/assets/standalone/1.png');
  }
  assert.equal(iconPath('/data/private'), '/assets/data/private');
});

test('新版首页可读取后才通知切换，前台并发检查只触发一次', async () => {
  const next = { ...b, releaseSequence: 9, releaseBase: '/data/releases/9' };
  let ready = false;
  const { api } = await start(path => {
    if (path === root) return a;
    if (path.startsWith(root + '?foreground=')) return next;
    if (ready && path === b.basePath + '/home.json') return { title: '新版' };
    return missing(path);
  });
  const actions = [];
  api.startCatalogSession(activate => actions.push(activate), assert.fail);
  assert.equal(await api.checkCatalogUpdate(), undefined);
  assert.equal(actions.length, 0);
  ready = true;
  assert.deepEqual(await Promise.all([api.checkCatalogUpdate(), api.checkCatalogUpdate()]), [true, true]);
  assert.equal(actions.length, 1);
  assert.equal((await api.loadManifest()).hash, a.hash);
  actions[0]();
  assert.equal((await api.loadManifest()).hash, b.hash);
  assert.equal(await api.checkCatalogUpdate(), false);
});

test('编辑和提交完成并回到前台后只执行优先级最高的更新', async () => {
  const { setUpdateVisible, holdUpdates, whenSafe } = await import('../apps/uni/src/shared/updates.ts');
  const actions = [];
  const close = holdUpdates(), finish = holdUpdates();
  whenSafe(() => actions.push('reload'));
  whenSafe(() => actions.push('home'), 1);
  close();
  assert.deepEqual(actions, []);
  setUpdateVisible(false);
  finish();
  whenSafe(() => actions.push('app'), 2);
  whenSafe(() => actions.push('reload'));
  assert.deepEqual(actions, []);
  setUpdateVisible(true);
  assert.deepEqual(actions, ['app']);
});
