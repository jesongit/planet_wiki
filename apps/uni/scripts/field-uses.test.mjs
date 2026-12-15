import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import * as Vue from 'vue';
import { parse, compileScript, compileTemplate } from 'vue/compiler-sfc';
import { resolveLegacyPath } from '../src/shared/routes.ts';
import { findItems, linkedUses, useItemId, hasItemUses, useIcon } from '../src/shared/item-uses.ts';
import * as legacy from '../src/pages/field/lib/uses.ts';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const uses = JSON.parse(read('../../../public/data/field/uses.json'));
const component = name => parse(read(`../src/${name}.vue`), { filename: name }).descriptor;
const button = component('components/ItemUsesButton');
const dialog = component('components/ItemUsesDialog');
const redirect = component('pages/field/uses');

function run(descriptor, deps, bindings = '') {
  const script = descriptor.scriptSetup.content.replace(/^import .*$/gm, '');
  return Function(...Object.keys(deps), stripTypeScriptTypes(script) + `\nreturn { ${bindings} };`)(...Object.values(deps));
}

test('517 个有效 ID 全量比对用途白名单，包含无卡材料，排除两种禁用食材及区间空洞', () => {
  const ids = Object.keys(uses.items).map(Number);
  assert.equal(ids.length, 519);
  const expected = ids.filter(id => id !== 48004 && id !== 48005);
  assert.equal(expected.length, 517);
  const actual = [];
  const end = Math.max(...ids) + 1;
  for (let id = 1; id <= end; id++) if (hasItemUses(id)) actual.push(id);
  assert.deepEqual(actual, expected);
  assert.deepEqual(findItems(uses, '').map(row => Number(row.id)), expected);
  assert.equal(legacy.linkedUses, linkedUses);
  for (const id of [0, -1, '41001', 41001.1, 48004, 48005, NaN, Infinity, Number.MAX_SAFE_INTEGER]) assert.equal(hasItemUses(id), false);
});

test('原页和兼容页共用轻量模块，问号按实际物品发事件并阻止卡片导航', () => {
  for (const descriptor of [button, dialog, redirect]) {
    const { bindings } = compileScript(descriptor, { id: descriptor.filename });
    const compiled = compileTemplate({ id: descriptor.filename, filename: descriptor.filename,
      source: descriptor.template.content, compilerOptions: { bindingMetadata: bindings } });
    assert.deepEqual(compiled.errors, []);
    assert.doesNotMatch(descriptor.scriptSetup.content, /from ['"][^'"]*pages\/field|from ['"]\.\/data|uses\.json/);
  }
  assert.doesNotMatch(button.scriptSetup.content + redirect.scriptSetup.content + read('../src/shared/item-uses.ts'), /loadVersionedData|fieldUses|uses\.json/);
  assert.match(dialog.scriptSetup.content, /from '\.\.\/shared\/data'/);
  const render = Vue.compile(button.template.content);
  const events = [];
  const ctx = { hasItemUses, emit: (...args) => events.push(args), id: 48004 };
  assert.equal(render(ctx, []).type, Vue.Comment);
  ctx.id = 41001;
  const node = render(ctx, []);
  assert.equal(node.props['aria-haspopup'], 'dialog');
  assert.match(node.props['aria-label'], /用途/);
  node.props.onClick({ stopPropagation() { events.push('stop'); }, preventDefault() { events.push('prevent'); } });
  assert.deepEqual(events, ['stop', 'prevent', ['open', 41001]]);
});

test('用途入口只显示一个次要色问号，沿用卡片触控范围，微信按下时不绘制按钮框', () => {
  const node = Vue.compile(button.template.content)({ id: 41001, hasItemUses }, []);
  assert.equal(node.children, '?');
  assert.match(node.props.class, /\bentry-icon-btn\b/);
  assert.equal(node.props['hover-class'], 'none');
  const css = button.styles[0].content;
  assert.match(css, /color:\s*var\(--ink-2\)/);
  assert.match(css, /background:\s*transparent/);
  assert.match(css, /border:\s*0/);
  assert.match(css, /box-shadow:\s*none/);
  assert.match(css, /\.item-uses-button::after\s*\{[^}]*display:\s*none/);
  assert.match(css, /:focus-visible/);
  assert.doesNotMatch(css, /[{;]\s*(?:(?:min-|max-)?(?:width|height)|padding|margin|position)\s*:|--yellow/);
});

async function mount(id, loadVersionedData = async () => uses) {
  const props = Vue.reactive({ id });
  const api = run(dialog, { ...pickVue(), defineProps: () => props, defineEmits: () => () => {},
    loadVersionedData, catalogError: (_, text) => text, findItems, linkedUses, useItemId, useIcon, asset: path => path },
  'selected, activeId, result, choices, search, select, error, load, group, recipeLimit, furnitureLimit, cover, suggestions, options, recipes, furniture, failed, limit');
  await Vue.nextTick();
  return { props, ...api };
}
function pickVue() {
  const { computed, ref, shallowRef, watch } = Vue;
  return { computed, ref, shallowRef, watch };
}

test('物品直达即显示，不二次选择，菜谱槽位、数量、手账外、锚点和切换重置正确', async () => {
  const calls = [];
  const ui = await mount(41001, async key => { calls.push(key); return uses; });
  assert.equal(ui.result.value.name, '三色锦鲤');
  assert.equal(ui.result.value.recipes.length, 19);
  assert.equal(ui.result.value.slotCount, 21);
  assert.equal(ui.choices.value.length, 0);
  assert.ok(ui.result.value.recipes.some(row => row.href === '/cooking/#recipe-2110027'));
  ui.recipeLimit.value = 24;
  ui.group.value = 'recipes';
  ui.props.id = 30104;
  await Vue.nextTick();
  assert.equal(ui.group.value, 'all');
  assert.equal(ui.recipeLimit.value, 12);
  assert.equal(ui.result.value.furniture.length, 99);
  assert.equal(ui.result.value.outside, 11);
  assert.equal(ui.result.value.furniture.find(row => row.href === '/furniture/#item-1411').qty, 10);
  assert.deepEqual(calls, ['fieldUses']);
  assert.match(dialog.template.content, /:href="recipe\.href"/);
  assert.match(dialog.template.content, /:href="target\.href"/);
  assert.match(dialog.template.content, /手账外/);
  assert.match(dialog.template.content, /来源尚未核实/);
});

test('搜索包括全部 21 种无卡材料，禁用或未知编号可清除，断网时可重试', async () => {
  const ui = await mount(-1);
  assert.equal(ui.choices.value.length, 517);
  for (const id of [30032, 150272, 150273, 150289, 152052, ...Array.from({ length: 16 }, (_, i) => 1141000 + i)]) {
    ui.search(`#${id}`);
    assert.equal(ui.result.value.name, uses.items[id].name);
  }
  ui.search('新春红包封面');
  assert.equal(ui.result.value.status, '未核实');
  ui.search('五色鲤');
  assert.equal(ui.result.value.status, '候选');
  for (const id of ['48004', '48005', '9999999']) {
    ui.select(id);
    assert.equal(ui.result.value, undefined);
    ui.search();
    assert.equal(ui.choices.value.length, 517);
  }
  let attempts = 0;
  const retry = await mount(30104, async () => { if (!attempts++) throw Error(); return uses; });
  assert.match(retry.error.value, /失败/);
  await retry.load();
  assert.equal(retry.result.value.name, '碎木');
  assert.equal(retry.error.value, '');
});

test('图标索引逐条匹配图鉴同名同号记录和实际发布资源，未核实图标留空', () => {
  const data = name => JSON.parse(read(`../../../public/data/${name}.json`));
  const optimized = JSON.parse(read('../../../src/lib/optimized-assets.json')).images;
  const garden = data('gardening');
  const sources = {
    items: [...data('creatures'), ...garden.flowers.map(f => ({ id: f.materialId, name: f.materialName, icon: f.icon })),
      ...garden.crops.flatMap(c => c.variants).map(v => ({ id: v.fruitId, name: v.fruitName, icon: v.icon })),
      ...garden.gathering, ...Object.entries(data('materials')).map(([id, row]) => ({ ...row, id: Number(id) }))],
    recipes: data('cooking'), furniture: data('furniture').items,
  };
  const seen = new Set();
  const counts = { items: 0, recipes: 0, furniture: 0 };
  for (const [kind, rows] of Object.entries(sources)) {
    for (const [id, entry] of Object.entries(uses[kind])) {
      assert.ok(!seen.has(id), `不应跨组共用 ${id}`);
      seen.add(id);
      const path = useIcon(uses, id);
      if (kind === 'items' && !hasItemUses(Number(id))) { assert.equal(path, undefined); continue; }
      const exact = rows.find(x => x.id === Number(id) && x.name === entry.name && x.icon &&
        (kind !== 'recipes' || x.productId === entry.productId));
      assert.equal(path, exact?.icon, `${kind} ${id} ${entry.name}`);
      if (!path) continue;
      counts[kind]++;
      const published = optimized['/' + path] ?? '/' + path;
      assert.ok(existsSync(new URL('../../../public' + published, import.meta.url)), published);
    }
  }
  assert.deepEqual(counts, { items: 499, recipes: 145, furniture: 317 });
  assert.equal(useIcon({ ...uses, dataRevision: 0 }, '41001'), undefined);
});

test('摘要按有效用途计数，隐藏编号和空组，保留槽位、真实数量与手账外提示', () => {
  assert.doesNotMatch(dialog.template.content, /\bID\b|\{\{\s*(?:selected|item\.id|activeId)\s*\}\}/);
  assert.match(dialog.template.content, /:aria-pressed="group ===/);
  assert.match(dialog.template.content, /v-if="\(group !== 'recipes' && result\.outside\)/);
  const all = findItems(uses, '');
  assert.equal(new Set(all.map(x => x.name)).size, all.length);
  assert.equal(linkedUses(uses, '41001').summary, '19 道菜 · 21 个食材槽');
  assert.equal(linkedUses(uses, '30104').summary, '99 件家具');
  for (const { id } of all) {
    const row = linkedUses(uses, id);
    assert.ok(row.summary && !/(?:^|· )0 /.test(row.summary));
    assert.equal(row.summary.includes('道菜'), row.recipes.length > 0);
    assert.equal(row.summary.includes('件家具'), row.furniture.length > 0);
    assert.equal(row.hasOutsideRecipe, row.recipes.some(recipe => !recipe.inHomepageCodex));
    for (const recipe of row.recipes) for (const slot of recipe.slots) {
      const original = uses.recipes[recipe.key].slots[slot.number];
      assert.equal(slot.qty, original.qty);
      assert.equal(slot.fixed, original.fixed);
      assert.equal(slot.label, original.label.replace(/^([红黄绿蓝]色)\1/, '$1'));
    }
  }
});

test('首屏限量，长列表可展开，搜同名过滤自身，图片出错仍可跳转', async () => {
  const calls = [];
  const ui = await mount(41001, async key => { calls.push(key); return uses; });
  assert.equal(ui.cover.value, 'assets/standalone/51583.png');
  assert.equal(ui.recipes.value.length, 12);
  ui.recipeLimit.value += 12;
  assert.equal(ui.recipes.value.length, 19);
  const { key, href } = ui.recipes.value[0];
  ui.failed.value.push(key, '41001');
  assert.equal(ui.cover.value, undefined);
  assert.equal(ui.recipes.value[0].icon, undefined);
  assert.equal(ui.recipes.value[0].href, href);
  ui.search();
  assert.equal(ui.options.value.length, 12);
  ui.limit.value += 24;
  assert.equal(ui.options.value.length, 36);
  ui.search('小麦');
  assert.ok(ui.suggestions.value.length > 0);
  assert.ok(ui.suggestions.value.every(item => item.name !== '小麦'));
  assert.ok(ui.result.value.recipes.length && ui.result.value.furniture.length);
  ui.select('30104');
  await Vue.nextTick();
  assert.equal(ui.furniture.value.length, 12);
  ui.furnitureLimit.value += 12;
  assert.equal(ui.furniture.value.length, 24);
  assert.deepEqual(calls, ['fieldUses']);
});

test('旧链接仅替换当前页，保留有效参数及双分享，拒绝插入额外查询和非正整数', () => {
  for (const id of ['41001', '150272', undefined, '0', '-1', '001', '1e2', '41001&tool=bad', ' 41001 ', '9999999999999999', ['41001']]) {
    const valid = ['41001', '150272'].includes(id);
    const target = '/gathering/?tool=uses' + (valid ? `&id=${id}` : '');
    let web, mini, card, timeline;
    run(redirect, { ref: Vue.ref, onLoad: fn => fn({ id }), pageOptions: options => options, useItemId, resolveLegacyPath,
      window: { location: { replace: url => { web = url; } } }, uni: { redirectTo: ({ url }) => { mini = url; } },
      onShareAppMessage: fn => { card = fn(); }, onShareTimeline: fn => { timeline = fn(); }, shareCard: value => value, shareTimeline: value => value });
    assert.equal(web, target);
    assert.equal(mini, target.replace('/gathering/', '/pages/gathering/index'));
    assert.deepEqual(card, timeline);
    assert.equal(card.path, '/pages/field/uses');
    assert.equal(card.query.id, valid ? Number(id) : undefined);
  }
});
