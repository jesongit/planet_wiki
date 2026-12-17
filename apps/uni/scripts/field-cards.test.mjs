import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { computed, ref, shallowRef, watch } from 'vue';
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc';
import '../../../scripts/build-wiki-data.mjs';
import map from '../../../public/data/starsea-map.json' with { type: 'json' };
import uses from '../../../public/data/field/uses.json' with { type: 'json' };
import { resolveLegacyPath, toLegacyUrl } from '../src/shared/routes.ts';
import { findItems, hasItemUses, linkedUses, useItemId } from '../src/shared/item-uses.ts';
import { shareCard, shareTimeline } from '../src/shared/weixin-share.ts';

const { buildVersionedModel } = await import('../../../scripts/wiki-data-model.mjs');
const { shop, cooking, gardening } = buildVersionedModel(map);
const source = name => readFileSync(new URL(`../src/${name}.vue`, import.meta.url), 'utf8');
const pages = ['gathering/index', 'gardening/crops', 'gardening/flowers', 'shop/index', 'cooking/index'];

test('五类卡片和家具服饰图鉴均可编译，弹窗只挂载在页面壳内一次', () => {
  for (const name of [...pages.map(path => `pages/${path}`), 'components/CatalogPage']) {
    const { descriptor, errors } = parse(source(name), { filename: name });
    assert.deepEqual(errors, [], name);
    const { bindings } = compileScript(descriptor, { id: name });
    const template = descriptor.template.content;
    const compiled = compileTemplate({ id: name, filename: name, source: template, compilerOptions: { bindingMetadata: bindings } });
    assert.deepEqual(compiled.errors, [], name);
    if (name === 'components/CatalogPage') continue;
    assert.equal((template.match(/<ItemUsesDialog\b/g) ?? []).length, 1, name);
    assert.match(template, /<ItemUsesDialog v-if="useId" :id="useId"(?: @result="shareUseId = \$event")? @close="useId = 0" \/>\s*<\/WikiShell>/);
    if (name === 'pages/gathering/index') assert.match(template, /@result="shareUseId = \$event"/);
    assert.match(template, /<ItemUsesButton :id="[\w.]+" @open="useId = \$event" \/>/);
    assert.doesNotMatch(template, /查用途|\/guides\/uses\//);
  }
});

test('五类页面均按物品 ID 隐藏无用途按钮，不依赖旧清单缺失的卡片字段', () => {
  for (const [rows, key, count] of [[gardening.gathering, 'id', 31], [gardening.crops.flatMap(crop => crop.variants), 'fruitId', 153],
    [gardening.flowers, 'materialId', 95], [shop.products, 'itemId', 3], [cooking.otherFoods, 'id', 5]]) {
    const actual = rows.map(row => row[key]).filter(hasItemUses);
    assert.equal(actual.length, count, key);
    assert.deepEqual(actual, rows.map(row => row[key]).filter(id => Object.hasOwn(uses.items, id)));
  }
  assert.match(source('components/ItemUsesButton'), /v-if="hasItemUses\(id\)"/);
});

test('商店物品编号与行锚点分离，肉蛋奶仍可开售卖条件并独立收藏', () => {
  const rows = shop.products.filter(row => uses.items[row.itemId]);
  assert.deepEqual(rows.map(row => [row.itemId, row.name, row.rowIds[0]]), [
    [2000050, '肉', 309001], [2000051, '蛋', 309002], [2000052, '奶', 309003],
  ]);
  const page = source('pages/shop/index');
  assert.match(page, /<ItemUsesButton :id="product\.itemId"[^>]*>\s*<CollectButton[^>]*:id="product\.mark\.id"/);
  assert.match(page, /product\.rowIds\.includes\(Number\(anchor\)\)/);
  assert.match(page, /:id="String\(product\.rowIds\[0\]\)"/);
  assert.match(page, /@click="open = open === product\.key/);
});

test('烹饪的五项有用途食物保留食物定位及菜谱星级', () => {
  const ids = cooking.otherFoods.map(row => row.id).filter(id => uses.items[id]).sort((a,b) => a-b);
  assert.deepEqual(ids, [30161, 30169, 30265, 30266, 30267]);
  const page = source('pages/cooking/index');
  assert.match(page, /v-for="food in foods" :id="'food-' \+ food\.id"[\s\S]*?<ItemUsesButton :id="food\.id"/);
  assert.match(page, /if \(anchor\.startsWith\("food-"\)\) foodsOpen\.value = true/);
  assert.match(source('components/RecipeCard'), /<CookingStars :id="recipe\.id"/);
});

test('六类图鉴的奖励栏独占筛选下方一行，家具服饰共享 kind', () => {
  for (const [path, kind] of [['pages/gardening/crops','kind="crop-variants"'], ['pages/gardening/flowers','kind="flowers"'],
    ['pages/cooking/index','kind="cooking"'], ['components/CatalogPage',':kind="kind"']]) {
    const page = source(path);
    assert.equal(page.match(/<CatalogRewards\b/g)?.length, 1, path);
    assert.ok(page.split('</CatalogFilters>')[1]?.trimStart().startsWith(`<CatalogRewards ${kind} />`), path);
  }
  assert.match(source('pages/creatures/index'), /<WikiPager[^]*?<\/view>\s*<CatalogRewards kind="creatures" \/>\s*<view v-if="creatures.length"/);
});

// 运行原页初始化和两类分享回调。图鉴尚未返回数据时也应能独立查用途。
function openGathering(options) {
  const script = parse(source('pages/gathering/index')).descriptor.scriptSetup.content.replace(/^import .*$/gm, '');
  let card, timeline;
  const deps = { computed, ref, shallowRef, watch, hasItemUses, useItemId, getCurrentInstance: () => null,
    useCatalogFeed: () => ({}), searchTerms: () => [], catalogPageSize: 48, pageOptions: opts => opts, onLoad: fn => fn(options),
    uni: { setNavigationBarTitle() {} }, loadVersionedData: async () => ({ gathering: [] }),
    onShareAppMessage: fn => { card = fn; }, onShareTimeline: fn => { timeline = fn; },
    shareCard, shareTimeline };
  const state = Function(...Object.keys(deps), stripTypeScriptTypes(script) + '\nreturn { useId, shareUseId, keyword };')(...Object.values(deps));
  return { ...state, card, timeline };
}

test('采集页同一弹窗连续切换搜索和结果，微信分享仅跟随已确认的当前物品', async () => {
  const script = parse(source('components/ItemUsesDialog')).descriptor.scriptSetup.content.replace(/^import .*$/gm, '');
  for (const initial of [150272, 999999, 48004, -1]) {
    const page = openGathering({ tool: 'uses', id: String(initial), q: '原页搜索' });
    const deps = { computed, ref, shallowRef, watch, useItemId, findItems, linkedUses,
      defineProps: () => ({ get id() { return page.useId.value; } }),
      defineEmits: () => (event, id) => { assert.equal(event, 'result'); page.shareUseId.value = id; },
      loadVersionedData: async key => { assert.equal(key, 'fieldUses'); return uses; } };
    const dialog = Function(...Object.keys(deps), stripTypeScriptTypes(script) + '\nreturn { search, select, keyword };')(...Object.values(deps));
    function check(id) {
      const query = 'tool=uses' + (id ? `&id=${id}` : '');
      assert.equal(page.card().path, `/pages/gathering/index?${query}`);
      assert.equal(page.timeline().query, query);
      assert.equal(page.useId.value, initial);
      assert.equal(page.keyword.value, '原页搜索');
    }
    check(initial === 150272 ? initial : 0);
    await Promise.resolve();
    check(initial === 150272 ? initial : 0);
    dialog.search(); check(0);
    dialog.select('30104'); check(30104);
    dialog.search('三色'); check(0);
    dialog.search('三色锦鲤'); check(41001);
    assert.equal(dialog.keyword.value, '三色锦鲤');
    dialog.search('无匹配物品'); check(0);
    dialog.select('150272'); check(150272);
    page.useId.value = 0;
    assert.equal(page.timeline().query, '');
    assert.equal(page.card().path, '/pages/gathering/index');
  }
});

test('采集用途搜索、无卡材料直达、关闭和重新选择均按当前状态分享', () => {
  const page = source('pages/gathering/index');
  assert.match(page, /<template #tools>\s*<WikiButton[^>]*@click="useId = -1">物品用途/);
  for (const url of ['/gathering/?tool=uses', '/gathering/?tool=uses&id=150272', '/gathering/all/?tool=uses&id=30104']) {
    assert.equal(toLegacyUrl(resolveLegacyPath(url)), url);
  }
  assert.ok(uses.items[150272]);
  const { useId, keyword, card, timeline } = openGathering({ view: 'all', tool: 'uses', id: '150272', q: '碎木' });
  assert.equal(useId.value, 150272);
  for (const id of [150272, 0, -1, 30104]) {
    useId.value = id;
    const expected = 'view=all' + (id ? '&tool=uses' : '') + (id > 0 ? `&id=${id}` : '');
    assert.equal(card().path, `/pages/gathering/index?${expected}`);
    assert.equal(timeline().query, expected);
    assert.equal(keyword.value, '碎木');
  }
  assert.equal(openGathering({ id: '30104' }).useId.value, 0);
  for (const id of [undefined, '', '-1', '0', '1.5', '12e2', '30104&x=1', '9999999999999999']) {
    const request = openGathering({ tool: 'uses', id });
    assert.equal(request.useId.value, -1);
    assert.equal(request.card().path, '/pages/gathering/index?tool=uses');
  }
});
