import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire, stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { withPetuniaRoutes } from '../../../src/lib/flower-routes.ts';

const require = createRequire(new URL('../package.json', import.meta.url));
const { ref, shallowRef, computed, nextTick, isReactive } = require('vue');
const { parse, compileScript, compileTemplate } = require('vue/compiler-sfc');
const component = name => parse(readFileSync(new URL(`../src/${name}.vue`, import.meta.url), 'utf8'), { filename: name }).descriptor;

function setup(name, deps, fields) {
  const source = component(name).scriptSetup.content.replace(/^import .*$/gm, '');
  const bindings = { ref, shallowRef, computed, nextTick, ...deps };
  return Function(...Object.keys(bindings), stripTypeScriptTypes(source) + `\nreturn { ${fields} };`)(...Object.values(bindings));
}

test('页面及组件脚本和统一模板可编译', () => {
  for (const name of ['components/SearchBar', 'components/RecipeDetails', 'pages/errors/not-found', 'pages/gardening/cultivation', 'pages/world/index']) {
    const descriptor = component(name);
    const { bindings } = compileScript(descriptor, { id: name });
    const result = compileTemplate({ id: name, filename: name, source: descriptor.template.content, compilerOptions: { bindingMetadata: bindings } });
    assert.deepEqual(result.errors, [], name);
  }
});

function cultivation(anchor) {
  const calls = [], scroll = [], hooks = {};
  const page = setup('pages/gardening/cultivation', {
    onShareAppMessage: callback => { hooks.card = callback; },
    onShareTimeline: callback => { hooks.timeline = callback; },
    shareCard: options => options, shareTimeline: options => options,
    asset: path => path, pageOptions: () => ({ anchor }), onLoad: callback => callback(),
    catalogError: (_, message) => message,
    history: { replaceState() {} }, scrollToAnchor: id => scroll.push(id),
    useCatalogBatch: () => ({ afterRender: callback => callback() }),
    withPetuniaRoutes,
    loadVersionedData: key => new Promise((resolve, reject) => calls.push({ key, resolve, reject })),
  }, 'tab, switchTab, status, species, loadFlowers');
  for (const share of [hooks.card, hooks.timeline]) {
    assert.deepEqual(share(), { path: '/pages/gardening/cultivation', title: '种植培育',
      query: { anchor: page.tab.value === 'flowers' ? 'flowers' : undefined } });
  }
  return { ...page, calls, scroll };
}

test('作物入口不请求花卉，切换复用请求，过期的花种定位不会打断作物页', async () => {
  for (const anchor of [undefined, 'crops', 'all-exotic', 'layouts']) {
    const page = cultivation(anchor);
    assert.equal(page.calls.length, 0);
    assert.deepEqual(page.scroll, anchor ? [anchor] : []);
    page.switchTab('flowers');
    page.switchTab('crops');
    page.switchTab('flowers');
    page.calls[0].resolve([{ species: '矮牵牛' }]);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(page.status.value, 'ready');
    page.switchTab('flowers');
    assert.equal(page.calls.length, 1);
  }
  const page = cultivation('玫瑰');
  page.switchTab('crops');
  page.calls[0].resolve([{ species: '玫瑰' }, { species: '矮牵牛' }]);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(page.scroll, []);
});

test('旧版路线只补读一次图鉴，按矮牵牛深链定位', async () => {
  const page = cultivation('矮牵牛');
  page.calls[0].resolve([{ species: '百合' }]);
  await nextTick();
  assert.deepEqual(page.calls.map(call => call.key), ['cultivation', 'gardening']);
  page.calls[1].resolve({ flowers: [52072, 52075, 52078, 56048, 56049, 56050].map(plantId =>
    ({ plantId, species: '矮牵牛', flowerInHomepageCodex: true })) });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.species.value, '矮牵牛');
  assert.deepEqual(page.scroll, ['矮牵牛']);
});

test('种植培育合并作物与花卉，原分享和花卉图鉴入口直达杂交路线', () => {
  const template = component('pages/gardening/cultivation').template.content;
  assert.match(template, /种植培育.*杂交路线/);
  const [plant, routes] = template.split('<section v-else id="flowers"');
  assert.match(plant, /<CropLayouts expanded \/>[\s\S]+培育花卉/);
  assert.doesNotMatch(plant, /route-filter/);
  assert.match(routes, /route-filter/);
  for (const anchor of ['flowers', 'flower-routes']) {
    const page = cultivation(anchor);
    assert.equal(page.tab.value, 'flowers');
    assert.equal(page.calls.length, 1);
  }
});

test('花种深链加载失败后重试仍可定位', async () => {
  const page = cultivation('玫瑰');
  assert.equal(page.tab.value, 'flowers');
  page.calls[0].reject(new Error('offline'));
  await nextTick();
  assert.equal(page.status.value, 'failed');
  const retry = page.loadFlowers();
  page.calls[1].resolve([{ species: '玫瑰' }, { species: '矮牵牛' }]);
  await retry;
  assert.equal(page.species.value, '玫瑰');
  assert.deepEqual(page.scroll, ['玫瑰']);
});

test('搜索挂载预热，手机分组连续追加，切换桌面保留按组展开', async () => {
  const calls = [];
  const page = setup('components/SearchBar', {
    onMounted: callback => callback(), onScopeDispose() {}, defineEmits() {},
    window: { matchMedia: () => ({ matches: true, addEventListener() {} }) },
    searchWiki: (rows, query) => query ? rows : [], searchKindLabels: {},
    loadVersionedData: key => new Promise(resolve => calls.push({ key, resolve })),
  }, 'entries, submitSearch, appendResults, resultGroups, mobile, limit');
  assert.equal(calls[0].key, 'searchIndex');
  page.submitSearch('鱼');
  assert.equal(calls.length, 1);
  calls[0].resolve(Array.from({ length: 32 }, (_, id) => ({ id, kind: id < 15 ? 'a' : 'b' })));
  await nextTick();
  assert.equal(isReactive(page.entries.value), false);
  const ids = () => page.resultGroups.value.flatMap(group => group.visible.map(row => row.id));
  assert.equal(ids().length, 12);
  page.appendResults();
  page.appendResults();
  assert.deepEqual(ids(), Array.from({ length: 24 }, (_, i) => i));
  await nextTick();
  page.appendResults();
  assert.equal(ids().length, 32);
  page.submitSearch('花');
  assert.equal(ids().length, 12);
  page.mobile.value = false;
  assert.equal(ids().length, 24);
  page.limit.value += 30;
  assert.equal(ids().length, 32);
});
