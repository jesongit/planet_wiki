import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { candidateIcon } from '../src/pages/guides/appraisal-icons.ts';
import { asset, assetPath } from '../src/shared/assets.ts';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { computed, ref, watch } from 'vue';
import { parse, compileScript, compileTemplate } from 'vue/compiler-sfc';
import * as appraisal from '../../../src/lib/appraisal.ts';
import { candidateHref } from '../../../src/components/appraisal/candidate.ts';
import creatures from '../../../public/data/creatures.json' with { type: 'json' };
import recipes from '../../../public/data/cooking.json' with { type: 'json' };
import garden from '../../../public/data/gardening.json' with { type: 'json' };
import { resolveLegacyPath, toLegacyUrl } from '../src/shared/routes.ts';
import { shareCard, shareTimeline } from '../src/shared/weixin-share.ts';

const items = appraisal.tags.flatMap(tag => tag.items);
const file = readFileSync(new URL('../src/pages/guides/appraisal.vue', import.meta.url), 'utf8');
const { descriptor } = parse(file);

test('候选逐一匹配真实 ID 与名称，双端路由和配方、果实锚点一致', () => {
  const targets = new Map();
  const counts = [];
  for (const [rows, key, title, path] of [
    [creatures, 'id', 'name', row => `/creatures/${row.id}/`],
    [recipes, 'productId', 'name', row => `/cooking/#recipe-${row.id}`],
    [garden.crops.flatMap(c => c.variants), 'fruitId', 'fruitName', row => `/gardening/crops/#fruit-${row.fruitId}`],
    [garden.gathering, 'id', 'name', row => `/gathering/#gather-${row.id}`],
  ]) {
    const before = targets.size;
    for (const row of rows) {
      const item = items.find(i => i.id === row[key]);
      if (!item) continue;
      assert.equal(row[title], item.name);
      assert.ok(!targets.has(item.id), `ambiguous ${item.id}`);
      assert.equal(candidateIcon(item.id), row.icon);
      targets.set(item.id, path(row));
    }
    counts.push(targets.size - before);
  }
  assert.deepEqual(counts, [288, 162, 90, 1]);
  assert.equal(items.length - targets.size, 23);
  for (const { id } of [...items, { id: 0 }, { id: 41025 }, { id: 2010120 }]) {
    const href = candidateHref(id);
    assert.equal(href, targets.get(id), String(id));
    if (href) assert.equal(toLegacyUrl(resolveLegacyPath(href)), href.replace(/^\/creatures\/(\d+)\/$/, '/creatures/?id=$1'));
  }
});

test('547 件候选小图可用，6 个同图物品不借链接，17 个无配置项保持中性', () => {
  const aliases = new Map([[41291,41002], [41294,41002], [48000,44052], [48002,43036], [48006,43036], [48009,43036]]);
  let total = 0;
  for (const item of items) {
    const icon = candidateIcon(item.id);
    if (item.rank === null) {
      assert.equal(icon, undefined);
      assert.equal(candidateHref(item.id), undefined);
      continue;
    }
    if (aliases.has(item.id)) {
      assert.equal(candidateHref(item.id), undefined);
      assert.equal(icon, creatures.find(c => c.id === aliases.get(item.id)).icon);
    }
    assert.ok(icon && existsSync(new URL('../../../public' + assetPath(icon), import.meta.url)), item.name);
    total++;
  }
  assert.equal(total, 547);
  assert.equal(candidateIcon(0), undefined);
});

function setup() {
  const hooks = {};
  const bindings = { computed, ref, watch, ...appraisal, candidateIcon, candidateHref, asset, pageOptions: options => options,
    onLoad: fn => { hooks.open = fn; }, onShareAppMessage: fn => { hooks.card = fn; },
    onShareTimeline: fn => { hooks.timeline = fn; }, shareCard, shareTimeline };
  const source = descriptor.scriptSetup.content.replace(/^import .*$/gm, '');
  return { ...Function(...Object.keys(bindings), stripTypeScriptTypes(source) + '\nreturn { choose, choices, groups, item, tag, theme, base, real, result, lookup, select };')(...Object.values(bindings)), ...hooks };
}

test('每件候选唯一关联标签，物品直达只列可用主题，点选显示该物品，分享保留物品 ID', () => {
  assert.equal(new Set(items.map(i => i.id)).size, items.length);
  const page = setup();
  for (const tag of appraisal.tags) {
    const available = appraisal.themes.filter(t => t.tagIds.includes(tag.id));
    assert.ok(available.length);
    for (const item of tag.items) {
      page.select();
      page.open({ item: String(item.id) });
      assert.equal(page.tag.value.id, tag.id);
      assert.deepEqual(page.choices.value, available);
      page.choose(available[0].id);
      const candidates = page.groups.value.flatMap(g => g.items);
      assert.deepEqual(candidates.map(c => c.id), tag.items.map(i => i.id));
      const icon = candidateIcon(item.id);
      assert.deepEqual(candidates.find(c => c.id === item.id), {
        id: item.id, name: item.name, href: candidateHref(item.id), icon: icon ? asset(icon) : undefined,
      });
      assert.equal(page.card().path, `/pages/guides/appraisal?item=${item.id}`);
      assert.equal(page.timeline().query, `item=${item.id}`);
    }
  }
});

test('无效物品回退普通查询，支持手动和题目输入，重置后不分享旧物品', () => {
  for (const item of ['-1', '41001&token=1', '41001.0', '9999999', '']) {
    const page = setup();
    page.open({ item });
    assert.equal(page.item.value, undefined);
    assert.equal(page.choices.value.length, appraisal.themes.length);
  }
  const page = setup();
  page.open({ item: '41001' });
  assert.equal(page.tag.value.name, '河鱼');
  assert.equal(page.choices.value.length, 26);
  page.lookup('怪异的炖菜');
  assert.equal(page.groups.value[0].items.length, 5);
  assert.equal(page.timeline().query, '');
  const theme = page.theme.value, tag = page.tag.value;
  page.select();
  page.choose(theme.id);
  page.choose(tag.id);
  assert.equal(page.groups.value[0].items.length, 5);
});

test('全部可用组合在题目识别与手动筛选中均展示所有品质，蓝白评级相同也分组', () => {
  const page = setup();
  let count = 0;
  for (const theme of appraisal.themes) for (const tag of appraisal.tags.filter(t => theme.tagIds.includes(t.id))) {
    page.lookup(theme.name + tag.name);
    const groups = page.groups.value;
    const expected = [...new Set(tag.items.map(i => i.rank === null ? 'unknown' : ['white','blue','purple','gold'][i.rank]))];
    assert.deepEqual(groups.map(g => g.tier), expected);
    assert.deepEqual(groups.flatMap(g => g.items.map(c => c.id)), tag.items.map(i => i.id));
    if (tag.name === '土豆') assert.deepEqual(groups.map(g => g.label), ['金色品质 · 稀有度 S','紫色品质 · 稀有度 A','蓝色品质 · 稀有度 B','白色品质 · 稀有度 B']);
    page.select();
    page.choose(theme.id);
    assert.equal(page.groups.value.length, 0);
    page.choose(tag.id);
    assert.deepEqual(page.groups.value, groups);
    count++;
  }
  assert.equal(count, 833);
});

test('价格查算保持独立，切换标签或主题时清空上次价格', async () => {
  const page = setup();
  page.lookup('怪异的炖菜');
  await Promise.resolve();
  assert.deepEqual(page.groups.value.map(g => g.items.length), [5,8,2]);
  page.base.value = '100';
  page.real.value = '150';
  assert.deepEqual(page.result.value, { percent: 50, grade: 'S' });
  page.select(page.theme.value.id);
  await Promise.resolve();
  assert.equal(page.result.value, undefined);
  assert.equal(page.real.value, '');
  assert.equal(page.base.value, '');
});

test('统一页面组件编译，沿用原站容器和物品色，静态版共用候选映射', () => {
  const id = 'appraisal';
  const { bindings } = compileScript(descriptor, { id });
  const result = compileTemplate({ id, filename: 'appraisal.vue', source: descriptor.template.content, compilerOptions: { bindingMetadata: bindings } });
  assert.deepEqual(result.errors, []);
  assert.doesNotMatch(file, /max-width|#[0-9a-f]{6}/i);
  for (const token of ['section-title', 'filter-panel', 'SearchField', 'filter-pill', 'market-input', 'WikiLink', 'WikiImage', 'mat-list', 'mat-pill', 'group in groups', ':key="group.tier"', 'candidate-current']) assert.ok(file.includes(token));
  assert.doesNotMatch(file, /展开全部品质|只看最高|expanded|groups\.slice|当前选品|查看图鉴|暂无图鉴|CatalogCard/);
  const ssr = readFileSync(new URL('../../../src/pages/guides/appraisal.astro', import.meta.url), 'utf8');
  assert.match(ssr, /candidateHref\(i\.id\)/);
});
