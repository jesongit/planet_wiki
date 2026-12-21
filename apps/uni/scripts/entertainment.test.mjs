import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import * as vue from 'vue';
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc';
import * as supplemental from '../../../src/lib/supplemental-catalogs.ts';
import { JOURNAL_VERSION, parseBackup } from '../../../src/lib/journal-backup.ts';
import * as search from '../src/shared/search.ts';
import * as filters from '../src/shared/filters.ts';
import { resolveLegacyPath, toLegacyUrl } from '../src/shared/routes.ts';
import { collectionIndex } from './collection-index.mjs';

const root = new URL('../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const hooks = registerHooks({ resolve(name, context, next) {
  if (context.parentURL?.endsWith('/shared/journal.ts') && name === './market-api.ts') {
    return { shortCircuit: true, url: 'data:text/javascript,export const journalShareValue=null,journalBackupValue=null,postJournalBackup=null' };
  }
  if (context.parentURL?.endsWith('/shared/item-collection.ts') && name === './journal') return next('./journal.ts', context);
  return next(name, context);
} });
globalThis.__ITEM_COLLECTIONS__ = collectionIndex(fileURLToPath(root));
const marks = await import('../src/shared/item-collection.ts');
const journal = await import('../src/shared/journal.ts');
hooks.deregister();
delete globalThis.__ITEM_COLLECTIONS__;
const storage = new Map();
globalThis.window = { localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) } };
globalThis.uni = {
  getStorageSync: key => storage.has(key) ? JSON.parse(storage.get(key)) : '',
  setStorageSync: (key, value) => storage.set(key, JSON.stringify(value)),
};
test.after(() => { delete globalThis.window; delete globalThis.uni; });

const filename = 'SupplementalCatalog.vue';
const { descriptor, errors } = parse(read(`apps/uni/src/components/${filename}`), { filename });
assert.deepEqual(errors, []);
const script = compileScript(descriptor, { id: 'entertainment' });
const template = descriptor.template.content;
assert.deepEqual(compileTemplate({ source: template, filename, id: 'entertainment', compilerOptions: { bindingMetadata: script.bindings } }).errors, []);
const { outputText } = ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });

// 执行真实组件的加载、筛选和定位逻辑，仅替代数据请求、分批渲染及滚动。
async function catalog(t, kind, props = {}) {
  const calls = [];
  const hooks = {};
  const modules = {
    vue: { ...vue, onMounted: fn => hooks.mount = fn, onUnmounted: fn => hooks.unmount = fn,
      onActivated: fn => hooks.activate = fn, onDeactivated: fn => hooks.deactivate = fn },
    '../shared/routes': { pageOptions: () => ({ anchor: location.hash.slice(1) }) },
    '../../../../src/lib/supplemental-catalogs': supplemental,
    '../shared/item-collection': marks, '../shared/search': search, '../shared/filters': filters,
    '../shared/data': { async loadVersionedData(key) {
      return JSON.parse(read(`public/data/${key}.json`)).map(row => ({ ...row, anchor: supplemental.supplementalEntryId(row.id) }));
    } },
    '../shared/catalog-batch': { useCatalogFeed: (_, rendered) => ({ rendered, locate: i => calls.push(i), afterRender: fn => fn() }) },
    '../shared/links': { scrollToAnchor: anchor => calls.push(anchor) },
  };
  const exports = {};
  new Function('require', 'exports', outputText)(key => modules[key] ?? {}, exports);
  const scope = vue.effectScope();
  t.after(() => scope.stop());
  const vm = scope.run(() => exports.default.setup({ kind, ...props }, { expose() {} }));
  await setImmediate();
  assert.equal(vm.status.value, '');
  return { vm, calls, hooks };
}

test('H5 补充图鉴同页切换锚点只补缺少的批次，已加载条目保留原列表', async t => {
  const { vm, calls, hooks } = await catalog(t, 'entertainment');
  const events = new EventTarget();
  const previous = globalThis.window;
  let nextFrame = 0;
  const frames = new Map();
  events.requestAnimationFrame = fn => { frames.set(++nextFrame, fn); return nextFrame; };
  events.cancelAnimationFrame = id => frames.delete(id);
  function paint() {
    for (const [id, callback] of [...frames]) { frames.delete(id); callback(); }
  }
  globalThis.window = events;
  globalThis.location = { pathname: '/entertainment/', hash: '#catalog-90053' };
  globalThis.document = { getElementById: id => id === 'catalog-20110' ? {} : null };
  t.after(() => { globalThis.window = previous; delete globalThis.location; delete globalThis.document; });
  const sync = () => events.dispatchEvent(new Event('hashchange'));
  const target = vm.rows.value.findIndex(r => r.id === 90053);
  assert.ok(target >= 12);
  hooks.mount();
  hooks.activate();
  sync();
  assert.deepEqual(calls.splice(0), [target]);
  paint(); // 列表底部追加下一批，布局完成之前不能滚动。
  assert.deepEqual(calls, []);
  paint();
  assert.deepEqual(calls.splice(0), ['catalog-90053']);
  location.hash = '#catalog-20110';
  sync();
  paint();
  sync();
  paint();
  assert.deepEqual(calls, []);
  paint();
  assert.deepEqual(calls.splice(0), ['catalog-20110']);
  sync();
  paint();
  hooks.deactivate();
  paint();
  hooks.activate();
  sync();
  location.hash = '';
  sync();
  paint(); paint();
  assert.deepEqual(calls, []);
  for (const hash of ['', '#unknown', '#supplemental-filters']) { location.hash = hash; sync(); }
  location.hash = '#catalog-90053';
  hooks.deactivate();
  sync();
  hooks.activate();
  location.pathname = '/gift-boxes/';
  sync();
  hooks.unmount();
  location.pathname = '/entertainment/';
  sync();
  assert.deepEqual(calls, []);
  assert.match(descriptor.styles[0].content, /\.supplemental-grid :deep\(\.catalog-card\), \.supplemental-anchor\s*\{\s*scroll-margin-top: 90px;/);
});

test('共用组件继续按原图鉴标记礼包奖励、头像及解锁路面的物品', async t => {
  const { vm: gifts } = await catalog(t, 'gift-boxes');
  const box = gifts.rows.value.find(row => row.id === 22017);
  assert.deepEqual(box.rewards.find(item => item.id === 90053).mark, { kind: 'items', id: 90053 });
  assert.deepEqual(box.rewards.find(item => item.id === 22052).mark, { kind: 'gift-boxes', id: 22052 });
  const { vm: avatars } = await catalog(t, 'avatars');
  const avatar = avatars.rows.value[0];
  assert.deepEqual(avatar.mark, { kind: 'avatars', id: avatar.id });
  const { vm: ground } = await catalog(t, 'ground-designs');
  const print = ground.rows.value.find(row => row.itemId);
  assert.deepEqual(print.mark, marks.itemMark(print.itemId));
});

test('娱乐用具按编号、正式名、别名、分类和限时标签检索，定位命中正式卡片', async t => {
  const { vm, calls } = await catalog(t, 'entertainment', { query: '优美波比', anchor: 'catalog-90053' });
  assert.deepEqual(calls, [0, 'catalog-90053']);
  const rows = vm.rows.value;
  assert.equal(rows.length, 44);
  assert.equal(new Set(rows.map(row => row.id)).size, rows.length);
  assert.equal(new Set(rows.map(row => row.category)).size, 9);
  for (const query of ['优美比波', '优美波比', '波比', '90053', '比波兔 优美波比']) {
    vm.keyword.value = query;
    assert.deepEqual(vm.results.value.map(row => [row.id, row.name]), [[90053, '优美比波']], query);
  }
  vm.keyword.value = '限时道具';
  assert.equal(vm.results.value.length, 9);
  vm.keyword.value = '';
  vm.filters.value = { category: '比波兔' };
  assert.equal(vm.results.value.length, 8);
  assert.ok(vm.results.value.every(row => row.category === '比波兔'));
  assert.match(template, /:id="cardId\(item.anchor\)"/);
  assert.match(template, /:href="item.relatedHref"[\s\S]*{{ item.relatedLabel }}/);
  assert.match(template, /<CollectButton :kind="item.mark.kind" :id="item.mark.id" :alias="item.mark.alias"/);
});

test('五个礼包的来源锚点与奖励一致，双向取消和已标记筛选复用原物品编号', async t => {
  const { vm } = await catalog(t, 'entertainment');
  const { vm: gifts } = await catalog(t, 'gift-boxes');
  const counts = {};
  vm.filters.value = { collect: 'done' };
  for (const row of vm.rows.value) {
    for (const href of [`/entertainment/#${row.anchor}`, row.relatedHref].filter(Boolean)) {
      assert.equal(toLegacyUrl(resolveLegacyPath(href)), href);
    }
    assert.deepEqual(row.mark, marks.itemMark(row.id));
    assert.equal(row.mark.kind, 'items');
    const boxes = gifts.rows.value.filter(box => box.rewards.some(reward => reward.id === row.id));
    if (!boxes.length) { assert.ok(!row.relatedHref); continue; }
    assert.equal(boxes.length, 1);
    const [box] = boxes;
    assert.equal(row.relatedHref, `/gift-boxes/#${box.anchor}`);
    assert.ok(row.relatedLabel.includes(box.name) && row.relatedLabel.includes('可能开出'));
    assert.ok(!row.source?.includes(box.name), `重复来源 ${row.id}`);
    if (row.id === 90053) {
      assert.equal(box.id, 22017);
      assert.doesNotMatch(`${row.source ?? ''} ${row.relatedLabel}`, /暖冬|签到|雪人/);
    }
    counts[box.id] = (counts[box.id] ?? 0) + 1;
    const reward = box.rewards.find(item => item.id === row.id);
    assert.equal(reward.name, row.name);
    assert.deepEqual(reward.mark, row.mark);
    for (const [from, to] of [[reward, row], [row, reward]]) {
      marks.toggleMark(from.mark);
      assert.equal(marks.marked(to.mark), true);
      assert.deepEqual(vm.results.value.map(item => item.id), [row.id]);
      marks.toggleMark(to.mark);
      assert.equal(vm.results.value.length, 0);
    }
  }
  assert.deepEqual(counts, { 22017: 7, 22019: 12, 22051: 1, 22052: 5, 22059: 4 });
  vm.filters.value = { collect: 'missing' };
  assert.equal(vm.results.value.length, vm.rows.value.length);
});

test('三件同名蛋糕只写各自的物品标记，不修改料理收藏或星级', async t => {
  const { vm } = await catalog(t, 'entertainment');
  const recipes = JSON.parse(read('public/data/cooking.json'));
  const cakes = vm.rows.value.filter(row => [90062, 90063, 90064].includes(row.id));
  assert.equal(cakes.length, 3);
  for (const row of cakes) {
    const recipe = recipes.find(recipe => recipe.name === row.name);
    assert.notEqual(recipe.id, row.id);
    marks.toggleMark(row.mark);
    assert.equal(journal.isCollected('items', row.id), true);
    assert.equal(journal.isCollected('cooking', recipe.id), false);
    assert.equal(journal.state.cookingStars[recipe.id], undefined);
    marks.toggleMark(row.mark);
  }
});

test('旧礼包标记恢复、重读和备份往返沿用 items:90053，不新增娱乐用具手账键', async t => {
  const { vm } = await catalog(t, 'entertainment');
  const old = { version: 6, collected: { items: ['90053'], 'gift-boxes': ['22017'] }, creatureStars: {}, cookingStars: {} };
  journal.restoreJournal(parseBackup(JSON.stringify(old)));
  journal.reloadJournal();
  vm.filters.value = { collect: 'done' };
  assert.deepEqual(vm.results.value.map(row => row.id), [90053]);
  const backup = parseBackup(JSON.stringify(journal.journalSnapshot()));
  assert.equal(backup.version, JOURNAL_VERSION);
  assert.deepEqual(backup.collected, old.collected);
  const { kind, id, alias } = vm.results.value[0].mark;
  journal.toggleCollected(kind, id, alias);
  assert.equal(journal.isCollected('gift-boxes', 22017), true);
  assert.equal(journal.isCollected('items', 90053), false);
  assert.ok(!Object.hasOwn(journal.state.collected, 'entertainment'));
});
