import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import ts from 'typescript';
import * as vue from 'vue';
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc';
import { isCropQuote } from '../../../functions/_lib/catalog.ts';
import { quotedCropOptions } from '../../../src/lib/market-crop-options.ts';
import { searchQuery } from '../../../src/scripts/search-query.ts';
import { matchesTerms, searchTerms } from '../src/shared/search.ts';
import { identityKey } from '../../../functions/_lib/merge.ts';
import { LIMITS } from '../../../functions/_lib/validate.ts';

const require = createRequire(import.meta.url);
const mp = createRequire(require.resolve('@dcloudio/uni-mp-weixin/package.json'));
const { preJs, initPreContext } = mp('@dcloudio/uni-cli-shared');
const src = new URL('../src/', import.meta.url);
const read = file => readFileSync(new URL(file, src), 'utf8');
const marketFile = name => `${name === 'MarketListing' ? 'components' : 'pages/mutual'}/${name}.vue`;
const flush = () => new Promise(resolve => setImmediate(resolve));

test('寄售报价和我的寄售隐藏数量，发布仍提交可售数量', () => {
  for (const name of ['MarketListing', 'ConsignmentBoard']) {
    const source = read(marketFile(name));
    assert.doesNotMatch(source, /数量|quantityMin|quantityMax/);
    assert.match(source, /价格/);
  }
  assert.match(read(marketFile('ConsignmentPublish')), /quantityMin: row.quantity, quantityMax: row.quantity/);
});
const period = { period: '2026-06-01', now: '2026-06-01T00:00:00Z', resetAt: '2026-06-01T01:00:00Z' };
const items = Array.from({ length: 16 }, (_, i) => ({ itemId: i + 1, id: i + 1, cropId: i + 1, name: '菜' + (i + 1), category: '作物果实', tabs: [] }));
const index = { ...period, groups: items.map(({ itemId }) => ({ itemId, count: 1 })) };
const catalog = { shop: { items }, crops: { crops: items } };
const page = { ...period, itemIds: [1, 2, 3, 4], page: 1, pageSize: 4, matchedItems: 6, posts: [] };
const api = {
  isCropQuote, quotedCropOptions, identityKey, LIMITS,
  useMobileFeed: () => vue.ref(false),
  loadVersionedData: async () => ({ items }), loadMarketCatalog: async () => catalog,
  searchTerms: query => query ? [query] : [], matchesTerms: (terms, name) => !terms.length || name === terms[0],
  consignmentGroupKey: group => String(group.itemId), isShareableShopItem: () => true,
  readPersonalMarket: (_, period) => ({ period, shops: [] }), MarketApiError: class extends Error {},
};

// 执行条件编译后的实际 setup，保留 Vue 的响应式调度，替换网络和宿主生命周期。
function mount(t, name, props, overrides, platform = 'mp-weixin') {
  initPreContext(platform);
  const scope = vue.effectScope();
  const mounted = [], unmounted = [];
  const modules = { ...api, ...overrides };
  function evaluate(source) {
    const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const exports = {};
    const load = id => id === 'vue' ? { ...vue, onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn) } : modules;
    Function('exports', 'require', 'uni', 'matchMedia', js)(exports, load, {
      getStorageSync() {}, onWindowResize() {}, offWindowResize() {},
      createSelectorQuery: () => ({
        in() { return this; }, select() { return this; },
        boundingClientRect(report) { report({ width: 375 }); return this; }, exec() {},
      }),
    }, () => ({ matches: false }));
    return exports;
  }
  Object.assign(modules, evaluate(preJs(read('shared/market-render.ts'))));
  const filename = marketFile(name);
  const { descriptor } = parse(preJs(read(filename)), { filename });
  const script = compileScript(descriptor, { id: name });
  const component = evaluate(script.content).default;
  const state = scope.run(() => component.setup(props, { expose() {}, emit() {} }));
  t.after(() => { scope.stop(); unmounted.forEach(fn => fn()); });
  mounted.forEach(fn => fn());
  return state;
}

test('三个市场组件的微信及 H5 模板都能独立编译', () => {
  process.env.UNI_INPUT_DIR = fileURLToPath(src);
  for (const id of ['MarketBoard', 'ConsignmentBoard', 'MarketListing']) {
    const filename = marketFile(id);
    const source = parse(read(filename), { filename }).descriptor.template.content;
    const result = mp('@dcloudio/uni-mp-compiler').compile(source, { filename, prefixIdentifiers: true, mode: 'module', isNativeTag: tag => ['view', 'text'].includes(tag) });
    assert.ok(result.code.length);
    assert.deepEqual(compileTemplate({ source, filename, id }).errors, []);
  }
});

test('菜价选择器按作物读音匹配番茄和茄子，搜索不能补入未报价作物', t => {
  const crops = ['番茄', '茄子'].map((name, cropId) => ({ name, cropId: cropId + 1 }));
  const props = vue.reactive({ items: [] });
  const picker = mount(t, 'MarketCombobox', props, { matchesTerms, searchTerms });
  for (const id of [1, 2]) {
    const posts = [{ period: period.period, entries: [{ cropId: id, price: 18 }] }];
    props.items = [...quotedCropOptions(crops, posts, period.period).values()];
    for (const [term, target] of [['fq', 1], ['qz', 2]]) {
      picker.query.value = term;
      const expected = target === id ? [id] : [];
      assert.deepEqual(picker.matches.value.map(item => item.value), expected);
      const query = searchQuery(term);
      assert.deepEqual(props.items.filter(item => query.matches(item.label, item.keywords, item.value)).map(item => item.value), expected);
    }
  }
});

for (const platform of ['h5', 'mp-weixin']) {
  test(`${platform} 手动发布用刷新后的本期完整榜单，空榜、过期和无效报价不可选`, async t => {
    const profile = { uid: '123', nick: '', starCode: '' };
    const other = { ...profile, uid: '456' };
    const quote = (cropId, price) => ({ cropId, price });
    const post = { profile, period: period.period, entries: [quote(2, 18), quote(999, 12)] };
    const current = [post, { ...post, profile: other, entries: [quote(1, 15), quote(2, 16), quote(3, 0)] },
      { ...post, period: 'old', entries: [quote(4, 10)] }];
    let posts = [];
    const board = mount(t, 'MarketBoard', { channel: 'crops' }, {
      peekCrops: () => undefined, marketList: async (_, fresh) => ({ ...period, posts: fresh ? posts : [post] }),
    }, platform);
    await flush();
    await board.openPublish();
    assert.equal(board.publishOpen.value, false);
    posts = current;
    board.submitSearch('菜2');
    await board.openPublish();
    assert.equal(board.publishOpen.value, true);
    assert.deepEqual(board.groups.value.map(group => group.id), [2]);
    const props = vue.reactive({ catalog, crops: true, shop: [], posts: board.posts.value, period: period.period });
    const sent = [];
    const form = mount(t, 'MarketCropShopPublish', props, {
      publishCrops: async body => { sent.push(body); return { post }; },
    }, platform);
    const options = () => form.options.value.map(option => option.value);
    assert.deepEqual(options(), [1, 2]);
    form.profileForm.value = { validate: () => profile, save() {} };
    form.loadProfile(profile);
    assert.deepEqual(form.cropRows.value, [{ cropId: 2, value: '18' }]);
    assert.deepEqual(options(), [1]);
    for (const id of [3, 4, 999, 1, 1]) await form.choose(id);
    assert.deepEqual(form.cropRows.value.map(row => row.cropId), [2, 1]);
    assert.deepEqual(options(), []);
    form.removeCrop(1);
    assert.deepEqual(options(), [1]);
    form.submit();
    await flush();
    assert.deepEqual(sent, [{ profile, period: period.period, entries: [quote(2, 18)] }]);
    form.replacement.value = { body: sent[0] };
    props.posts = [];
    form.confirmReplacement();
    form.submit();
    assert.equal(sent.length, 1);
    assert.deepEqual(options(), []);
    form.loadProfile(other);
    form.loadProfile(profile);
    assert.deepEqual(form.cropRows.value, []);
    board.expirePeriod();
    assert.equal(board.publishOpen.value, false);
  });
}

test('菜价首屏命中缓存，排序和筛选基于全量，主动刷新绕过缓存', async t => {
  const posts = [{ id: 'a', period: period.period, profile: {}, entries: items.map(({ cropId }) => ({ cropId, price: cropId })) }];
  const calls = [];
  const pending = Promise.withResolvers();
  const board = mount(t, 'MarketBoard', { channel: 'crops' }, {
    peekCrops: () => ({ ...period, posts }), marketList: async (...args) => { calls.push(args); return args[1] ? { ...period, posts: [] } : pending.promise; },
  });
  await flush();
  assert.equal(board.groups.value.length, 16);
  assert.ok(board.renderedGroups.value.length < 16);
  board.submitSearch('菜16');
  assert.equal(board.renderedGroups.value[0].id, 16);
  const first = board.groups.value;
  pending.resolve({ ...period, posts }); await flush();
  assert.equal(board.groups.value, first);
  await board.refresh();
  assert.deepEqual(calls, [['crops', false, true], ['crops', true, true]]);
  assert.equal(board.groups.value.length, 0);
});

test('网页菜价和商店在网络未返回时先显示有效快照，未展开种子时不读种植目录', async t => {
  const posts = [{ id: 'a', period: period.period, profile: {}, entries: [{ cropId: 1, price: 8 }] }];
  const crops = Promise.withResolvers(), shop = Promise.withResolvers();
  let seedLoads = 0;
  const first = mount(t, 'MarketBoard', { channel: 'crops' }, {
    peekCrops: () => ({ ...period, posts }), marketList: (_kind, _fresh, reuse) => reuse && crops.promise,
  }, 'h5');
  const second = mount(t, 'MarketBoard', { channel: 'shop' }, {
    peekShopPage: () => page, fetchShopPage: query => query.reuse && shop.promise,
    loadVersionedData: async () => { seedLoads++; return {}; },
  }, 'h5');
  await flush();
  assert.equal(first.groups.value.length, 1);
  assert.equal(second.groups.value.length, page.itemIds.length);
  assert.equal(seedLoads, 0);
  crops.resolve({ ...period, posts: [] }); shop.resolve(page);
  await flush();
  assert.equal(first.groups.value.length, 0);
  second.seedsExpanded.value = true;
  await flush();
  assert.equal(seedLoads, 1);
});

test('商店按初始过滤条件命中，切换搜索后旧分页不会串入，种子清单按需读取', async t => {
  const pending = Promise.withResolvers();
  const seen = [];
  const board = mount(t, 'MarketBoard', { channel: 'shop', initialShopFilters: { q: ' 菜 ', shelf: 'A' } }, {
    peekShopPage: query => { seen.push(query.q, query.shelf); return query.q === '菜' ? page : undefined; },
    fetchShopPage: async query => query.page === 2 ? pending.promise : query.q === '菜' ? page : { ...page, itemIds: [6] },
    loadVersionedData: async key => { seen.push(key); return {}; },
  });
  await flush();
  assert.deepEqual(seen, ['菜', 'A']);
  const more = board.loadMore();
  board.submitSearch('菜6');
  assert.equal(board.visibleShop.value, undefined);
  pending.resolve({ ...page, page: 2, itemIds: [5, 6] });
  await more; await flush();
  assert.deepEqual(board.groups.value.map(group => group.id), [6]);
  board.seedsExpanded.value = true;
  await flush();
  assert.equal(seen.at(-1), 'gardening');
});

test('寄售按整页读取预热报价，刷新隔离同一期迟到响应，分页与搜索保持完整', async t => {
  const pending = Promise.withResolvers();
  const seen = [];
  const replies = (keys, id) => ({ groups: keys.map(key => ({ key, listings: [{ id }], nextCursor: null })) });
  const board = mount(t, 'ConsignmentBoard', {}, {
    peekConsignments: () => index,
    peekQuotes: keys => keys[0] === '1' ? replies(keys, 'warm') : undefined,
    consignmentIndex: async fresh => { seen.push(fresh); return index; },
    consignmentQuotes: async (keys, _, cursor, fresh) => { seen.push([keys.length, fresh]); return fresh ? replies(keys, 'current') : pending.promise; },
  });
  await flush();
  assert.equal(Object.keys(board.offers.value).length, 12);
  assert.equal(board.rendered.value.length, 3);
  board.page.value = 2;
  await flush();
  await board.run(board.load); await flush();
  pending.resolve(replies(['13'], 'old')); await flush();
  assert.equal(board.offers.value['13'].listings[0].id, 'current');
  assert.deepEqual(seen, [false, [12, false], [4, false], true, [4, true]]);
  board.submitSearch('菜16');
  assert.equal(board.page.value, 1);
  assert.equal(board.rendered.value[0].itemId, 16);
});

for (const platform of ['h5', 'mp-weixin']) {
  test(`${platform} 寄售合并首屏免二次请求，手机追加、手动刷新和筛选`, async t => {
    let more;
    const requests = [];
    const reply = key => ({ key, listings: [{ id: key, period: period.period }], nextCursor: 'next' });
    const preview = items.slice(0, 12).map(({ id }) => reply(String(id)));
    const board = mount(t, 'ConsignmentBoard', {}, {
      useMobileFeed: fn => { more = fn; return vue.ref(true); },
      peekConsignments: () => undefined, peekQuotes: () => undefined,
      consignmentIndex: async fresh => { requests.push(fresh); return { ...index, preview }; },
      consignmentQuotes: async (keys, _, cursor, fresh) => {
        requests.push([keys, fresh]); return { groups: keys.map(reply) };
      },
    }, platform);
    await flush();
    assert.deepEqual(requests, [false]);
    assert.equal(board.offers.value['1'].nextCursor, 'next');
    assert.equal(board.visible.value.length, 12);
    more(); more(); await flush();
    assert.equal(board.visible.value.length, 16);
    assert.equal(board.visible.value[0].itemId, 1);
    await board.run(board.load); await flush();
    const tail = ['13', '14', '15', '16'];
    assert.deepEqual(requests, [false, [tail, false], true, [tail, true]]);
    board.submitSearch('菜16'); await flush();
    assert.equal(board.page.value, 1);
    assert.equal(board.visible.value[0].itemId, 16);
  });

  test(`${platform} 商店触底只追加一次，末页停止`, async t => {
    let more;
    const pages = [];
    const board = mount(t, 'MarketBoard', { channel: 'shop' }, {
      useMobileFeed: fn => { more = fn; return vue.ref(true); },
      peekShopPage: () => undefined,
      fetchShopPage: async query => {
        pages.push(query.page ?? 1);
        return query.page ? { ...page, page: 2, itemIds: [5, 6] } : page;
      },
    }, platform);
    await flush(); more(); more(); await flush(); more(); await flush();
    assert.deepEqual(pages, [1, 2]);
    assert.deepEqual(board.groups.value.map(row => row.id), [1, 2, 3, 4, 5, 6]);
  });
}

test('微信寄售目录加载失败时不安装索引，重试重读目录，已过期的响应不会显示', async t => {
  let attempts = 0;
  const board = mount(t, 'ConsignmentBoard', {}, {
    loadVersionedData: async () => { if (!attempts++) throw new Error('目录错误'); return { items }; },
    peekConsignments: () => undefined,
    consignmentIndex: async () => ({ ...index, now: period.resetAt }),
  });
  await flush();
  assert.equal(board.error.value, '目录错误');
  assert.equal(board.period.value, '');
  await board.run(board.load);
  assert.equal(attempts, 2);
  assert.match(board.error.value, /刷新/);
  assert.equal(board.groups.value.length, 0);
});

test('目录慢于榜单且已跨期时拒绝旧数据，下一次时钟触发强制读取', async t => {
  const directory = Promise.withResolvers();
  const initial = Date.now();
  const clock = t.mock.method(Date, 'now', () => initial);
  const board = mount(t, 'MarketBoard', { channel: 'crops' }, {
    loadMarketCatalog: () => directory.promise, peekCrops: () => undefined,
    marketList: async (_, fresh) => fresh ? { ...period, posts: [], period: '2026-06-02' } : { ...period, posts: [] },
  });
  await flush();
  clock.mock.mockImplementation(() => initial + 3_601_000);
  directory.resolve(catalog); await flush();
  assert.equal(board.period.value, undefined);
  assert.match(board.error.value, /换期/);
  await board.tick();
  assert.equal(board.period.value.period, '2026-06-02');
});

test('菜价发布与快照校正并发时，发布成功后强制刷新且不显示旧响应', async t => {
  const pending = Promise.withResolvers();
  const calls = [];
  const board = mount(t, 'MarketBoard', { channel: 'crops' }, {
    peekCrops: () => ({ ...period, posts: [] }),
    marketList: async (_, fresh) => { calls.push(fresh); return fresh ? { ...period, posts: [] } : pending.promise; },
    identityKey: () => 'me', savePersonalMarket: () => true,
  });
  await flush();
  board.completePublish({ ...period, profile: {}, entries: [] });
  pending.resolve({ ...period, posts: [{ id: 'old', entries: [] }] }); await flush();
  assert.deepEqual(calls, [false, true]);
  assert.equal(board.posts.value.length, 0);
  assert.equal(board.notice.value, '发布成功');
});

test('H5 一次展示全部报价，微信报价分批补齐', async t => {
  const rows = items.map(({ id }) => ({ postId: String(id), profile: {}, entry: { updatedAt: 0 }, price: 1 }));
  for (const platform of ['h5', 'mp-weixin']) {
    const listing = mount(t, 'MarketListing', { rows, kind: 'crops' }, { quoteTime: () => '' }, platform);
    assert.equal(listing.quoteRows.value.length, platform === 'h5' ? 16 : 8);
    await new Promise(resolve => setTimeout(resolve, 90));
    assert.equal(listing.quoteRows.value.length, 16);
  }
});
