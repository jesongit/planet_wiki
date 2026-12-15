import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const vue = require('vue');
const ts = require('typescript');
const { parse, compileScript, compileTemplate } = require('vue/compiler-sfc');
const read = path => readFileSync(new URL('../../../' + path, import.meta.url), 'utf8');
const component = read('apps/uni/src/components/CatalogSets.vue');
function evaluate(source, modules) {
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function('require', 'exports', 'uni', outputText)(key => modules[key] ?? {}, exports,
    { setNavigationBarTitle() {}, showToast() {} });
  return exports;
}
const quality = evaluate(read('src/lib/catalog-quality.ts'), {});
const catalog = evaluate(read('apps/uni/src/shared/catalog.ts'), {
  '../../../../src/lib/catalog-page': evaluate(read('src/lib/catalog-page.ts'), {}),
  '../../../../src/lib/catalog-quality': quality,
});
const search = evaluate(read('apps/uni/src/shared/search.ts'), {
  './pinyin-initials.ts': evaluate(read('apps/uni/src/shared/pinyin-initials.ts'), {}),
});
const sets = Array.from({ length: 26 }, (_, id) => ({
  id, name: `套装${id}`, members: [{ id, name: id === 25 ? '麦田拾穗' : `成员${id}`, source: '商店' }],
}));

async function setup(t, { weixin = true, kind = 'furniture', setId, index } = {}) {
  const filename = 'CatalogSets.vue';
  const source = component.replace(/(?:\/\/|<!--) #ifdef MP-WEIXIN(?: -->)?([\s\S]*?)(?:\/\/|<!--) #endif(?: -->)?/g,
    (_, body) => weixin ? body : '');
  const { descriptor, errors } = parse(source, { filename });
  assert.deepEqual(errors, []);
  const script = compileScript(descriptor, { id: 'sets' });
  assert.deepEqual(compileTemplate({ source: descriptor.template.content, filename, id: 'sets',
    compilerOptions: { bindingMetadata: script.bindings } }).errors, []);
  const calls = [];
  const marked = vue.reactive(new Set());
  const hooks = { checks: 0 };
  const scope = vue.effectScope();
  t.after(() => scope.stop());
  const page = evaluate(script.content, {
    vue, '../shared/mobile-feed': evaluate(read('apps/uni/src/shared/mobile-feed.ts')
      .replace(/\/\/ #ifdef (MP-WEIXIN|H5)([\s\S]*?)\/\/ #endif/g, (_, platform, body) => (platform === 'MP-WEIXIN') === weixin ? body : ''),
      { vue, '@dcloudio/uni-app': { onReachBottom(fn) { hooks.bottom = fn; } } }),
    '../../../../src/lib/catalog-quality': quality, '../shared/catalog': catalog, '../shared/search': search,
    '../shared/data': {
      catalogError: (_, fallback) => fallback,
      async loadVersionedData(key) { calls.push(key); return key.endsWith('Sets') ? sets : index(); },
    },
    '../shared/journal': { isCollected(_, id) { hooks.checks++; return marked.has(id); } },
  }).default;
  const events = [];
  const vm = scope.run(() => page.setup({ kind, setId }, { expose() {}, emit: (...args) => events.push(args) }));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(events, setId === undefined ? [] : [['resolved', sets.find(set => set.id === setId)]]);
  return { vm, calls, hooks, marked };
}

test('微信套装仅触底追加，收藏只重算相关进度，搜索覆盖未展开成员并重置批次', async t => {
  const { vm, calls, hooks, marked } = await setup(t);
  assert.deepEqual(calls, ['furnitureSets']);
  assert.equal(vm.rendered.value.length, 12);
  assert.equal(hooks.checks, 12);
  hooks.bottom();
  assert.equal(vm.rendered.value.length, 24);
  assert.equal(hooks.checks, 24);
  marked.add(0);
  assert.equal(vm.rendered.value[0].state.all, true);
  assert.equal(hooks.checks, 25);
  vm.keyword.value = 'mtss';
  await vue.nextTick();
  assert.deepEqual(vm.rendered.value.map(entry => entry.id), [25]);
  vm.keyword.value = '';
  await vue.nextTick();
  assert.equal(vm.rendered.value.length, 12);
});

test('H5 服饰套装保留全量列表和成员搜索', async t => {
  const { vm, calls, hooks } = await setup(t, { weixin: false, kind: 'appearance' });
  assert.deepEqual(calls, ['appearanceSets']);
  assert.equal(hooks.bottom, undefined);
  assert.equal(vm.rendered.value.length, sets.length);
  vm.keyword.value = '麦田';
  assert.equal(vm.rendered.value[0].id, 25);
});

test('套装详情先显示成员，索引失败时保留内容并可单独重试，链接采用整表排序', async t => {
  let reject;
  const pending = new Promise((_, fail) => { reject = fail; });
  const items = Array.from({ length: 49 }, (_, id) => ({ id, catalogRank: 49 - id, group: '桌子', mats: [{ qty: 2 }] }));
  let attempts = 0;
  const { vm, calls } = await setup(t, { setId: 0, index: () => attempts++ ? items : pending });
  assert.equal(vm.status.value, 'ready');
  assert.equal(vm.members.value[0].source, '商店');
  assert.equal(vm.members.value[0].href, undefined);
  reject(new Error('offline'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(vm.status.value, 'ready');
  assert.equal(vm.indexFailed.value, '未能读取单品资料');
  assert.equal(vm.members.value[0].name, '成员0');
  await vm.loadIndex();
  assert.equal(vm.indexFailed.value, '');
  assert.deepEqual(calls, ['furnitureSets', 'furnitureIndex', 'furnitureIndex']);
  assert.equal(vm.members.value[0].href, '/furniture/page/2/#item-0');
  assert.equal(vm.members.value[0].summary.mats[0].qty, 2);
  assert.equal(vm.members.value[0].tierLabel, '桌子');
  assert.equal(items[0].id, 0);
});
