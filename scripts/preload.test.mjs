import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { recordPerf, performanceSnapshot } from '../apps/uni/src/shared/performance.ts';

const calls = [];
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (!context.parentURL?.endsWith('/preload.ts')) return next(specifier, context);
    if (specifier === './performance') return next(specifier + '.ts', context);
    const source = {
      './assets': 'export const asset = icon => `https://example.org/${icon}`;',
      './first-icons': 'export const firstIconFor = url => url.endsWith("/local.png") ? "local.webp" : undefined;',
      './thumbnails': 'export const thumbnailFor = src => src;',
      './image-cache': 'export const prefetchImages = urls => globalThis.uni.images(urls);',
      './data': 'export const loadListData = (...args) => globalThis.uni.list(...args), loadVersionedData = (...args) => globalThis.uni.catalog(...args);',
    }[specifier];
    if (!source) return next(specifier, context);
    return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(source) };
  },
});
const { iconUrls, preloadPlan, trackCatalogs, warmHome } = await import('../apps/uni/src/shared/preload.ts');
hooks.deregister();

test('按网络限制预加载，忽略搜索和市场记录', () => {
  const recent = ['consignmentCatalog', 'searchIndex', 'shop', 'actions', 'cooking'];
  for (const network of ['unknown', 'none', '2g', '3g']) assert.deepEqual(preloadPlan(network, recent), []);
  for (const network of ['4g', '5g']) assert.deepEqual(preloadPlan(network, recent), ['actions']);
  assert.deepEqual(preloadPlan('wifi', recent), ['shop', 'actions']);
});

test('微信首页跳过自带索引的商店、烹饪分包，保留其他最近频道和预热额度', t => {
  globalThis.wx = {};
  t.after(() => { delete globalThis.wx; });
  assert.deepEqual(preloadPlan('wifi', ['shop', 'cooking', 'gardening']), ['gardening', 'creatures']);
  assert.deepEqual(preloadPlan('wifi', ['cooking', 'shop']), ['creatures', 'furnitureIndex']);
});

test('离开首页停止排队，Wi-Fi 预取轻量动物索引和不超过 8 个图标', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let network = 'wifi';
  globalThis.uni = {
    getStorageSync: () => ['shop'], setStorage: ({ data }) => calls.push(data),
    getNetworkType: ({success}) => success({networkType: network}),
    catalog: (key, options) => { calls.push([key, options]); return []; },
    list: (key, options) => { calls.push([key, options]); return Array.from({length:48}, (_,i) => ({icon: i + '.png'})); },
    images: urls => { calls.push(urls); return () => calls.push('stop'); },
  };
  t.after(() => { delete globalThis.uni; });
  trackCatalogs();
  recordPerf('data:open', {key:'creaturesIndex'});
  recordPerf('data:open', {key:'consignmentCatalog'});
  warmHome()();
  const advance = async () => { t.mock.timers.tick(2000); await new Promise(resolve => setImmediate(resolve)); };
  await advance();
  assert.deepEqual(calls, [['creatures', 'shop']]);
  const stop = warmHome();
  await advance();
  assert.deepEqual(calls[1], ['creatures', {prefetch:true}]);
  assert.equal(calls[2].length, 8);
  stop();
  await advance();
  assert.deepEqual(calls.slice(3), ['stop']);
  network = '4g';
  warmHome();
  await advance();
  assert.deepEqual(calls.slice(4), [['loomix-shopping', {prefetch:true}]]);
});

test('跳过包内图标、空行和重复地址后再计入预热额度', () => {
  const products = [...Array(8).fill({ icon: 'local.png' }), {}, { icon: '0.png' },
    ...Array.from({ length: 12 }, (_, i) => ({ icon: i + '.png' }))];
  assert.deepEqual(iconUrls({ products }), Array.from({ length: 8 }, (_, i) => `https://example.org/${i}.png`));
  assert.deepEqual(iconUrls([{ avatar: 'npc.png' }]), ['https://example.org/npc.png']);
  assert.deepEqual(iconUrls({ crops: [{ variants: [{ icon: 'crop' }] }], flowers: [{ materialIcon: 'flower' }],
    gathering: [{ icon: 'fruit' }], chains: [{ icon: 'seed' }] }),
    ['crop', 'flower', 'fruit', 'seed'].map(path => `https://example.org/${path}`));
});

test('本地诊断记录有界且导出快照不可改写原始记录', () => {
  for (let i=0; i<300; i++) recordPerf('test', {i});
  const snapshot = performanceSnapshot();
  assert.ok(snapshot.length <= 200);
  snapshot.at(-1).detail.i = 0;
  assert.equal(performanceSnapshot().at(-1).detail.i, 299);
});
