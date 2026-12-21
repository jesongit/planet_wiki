import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import '../../../scripts/build-wiki-data.mjs';
import map from '../../../public/data/starsea-map.json' with { type: 'json' };
import uses from '../../../public/data/field/uses.json' with { type: 'json' };
import { resolveLegacyPath, toLegacyUrl } from '../src/shared/routes.ts';

const { buildVersionedModel } = await import('../../../scripts/wiki-data-model.mjs');
const { gardening } = buildVersionedModel(map);
const page = path => readFileSync(new URL(`../src/pages/${path}.vue`, import.meta.url), 'utf8');

function checkRoute(slug, query = '') {
  const href = `/guides/${slug}/${query}`;
  const path = resolveLegacyPath(href);
  assert.equal(path, `/pages/field/${slug}${query}`);
  assert.equal(toLegacyUrl(path), href);
}

for (const [path, variable, key, rows, expected] of [
  ['gathering/index', 'item', 'id', gardening.gathering, 31],
  ['gardening/crops', 'variant', 'fruitId', gardening.crops.flatMap(crop => crop.variants), 153],
  ['gardening/flowers', 'flower', 'materialId', gardening.flowers, 95],
]) {
  test(`${path} 只给有用途的物品提供双端直达，沿用收藏按钮`, () => {
    const source = page(path);
    assert.ok(source.includes(`<ItemUsesButton :id="${variable}.${key}" @open="useId = $event" />`));
    assert.doesNotMatch(source, /\/guides\/uses\/|查用途|\.hasUses/);
    if (variable === 'flower') {
      const card = readFileSync(new URL('../src/components/FlowerCard.vue', import.meta.url), 'utf8');
      assert.match(source, /<FlowerCard [^>]+>\s*<ItemUsesButton/);
      assert.match(card, /<slot \/>\s*<CollectButton/);
      assert.doesNotMatch(readFileSync(new URL('../src/components/FlowerCardDialog.vue', import.meta.url), 'utf8'), /ItemUsesButton/);
    } else assert.match(source, /<ItemUsesButton[^>]+>\s*<CollectButton\b/);
    assert.doesNotMatch(source, /fieldUses|field\/uses\.json/);
    assert.equal(rows.filter(row => row.hasUses).length, expected);
    for (const row of rows) {
      const id = row[key];
      const target = uses.items[id];
      const available = ![48004, 48005].includes(id) && !!target &&
        (Object.keys(target.recipes).length > 0 || Object.keys(target.furniture).length > 0);
      assert.equal(Boolean(row.hasUses), available, `${key} ${id}`);
      if (available) checkRoute('uses', `?id=${id}`);
    }
  });
}

test('碎木反查对齐家具数量和守耕稻草人的碎木用量', () => {
  const wood = gardening.gathering.find(item => item.name === '碎木');
  assert.equal(wood.id, 30104);
  assert.equal(wood.hasUses, true);
  const { furniture } = uses.items[wood.id];
  assert.equal(Object.keys(furniture).length, 99);
  assert.equal(furniture[1411], 10);
});

test('菜肴图鉴移除熟练度下拉，攻略直达和分享仍可用，其他工具按需展开', () => {
  for (const [path, slug, original, title] of [
    ['gardening/flowers', 'hair', '杂交路线', '染发花材'], ['cooking/index', 'cooking', '<RecipeCard', '烹饪熟练度'],
    ['guides/decoration', 'homes', '设计分类', '房屋升级与评分'],
  ]) {
    const source = page(path);
    assert.ok(source.includes(original));
    assert.ok(!source.includes(`href="/guides/${slug}/"`));
    assert.ok(source.includes(`tool === "${slug}"`));
    assert.ok(source.includes(`tool: toolOpen.value ? "${slug}" : undefined`));
    if (slug === 'cooking') {
      assert.doesNotMatch(source, /烹饪熟练度|toolOpen = !toolOpen/);
      assert.match(source, /<GuideTools v-if="toolOpen" kind="cooking" embedded/);
    } else {
      assert.ok(source.includes(`@click="toolOpen = !toolOpen">${title}`));
      assert.match(source, /v-if="toolOpen !== undefined" v-show="toolOpen"/);
      assert.ok(source.includes(`<GuideTools kind="${slug}" embedded`));
    }
    if (slug === 'hair') assert.match(source, /@select="showFlower"/);
    if (slug === 'cooking') assert.match(source, /@open="showRecipe"/);
    const legacy = page(`field/${slug}`);
    assert.match(legacy, /import '\.\/data'/);
    assert.ok(legacy.includes(`<GuideTools kind="${slug}"`));
    assert.ok(legacy.includes(`path: '/pages/field/${slug}'`));
    assert.match(legacy, /onShareAppMessage\(/);
    assert.match(legacy, /onShareTimeline\(/);
    checkRoute(slug);
  }
});

test('星屿登陆展示消耗并保留星海地图与登陆入口', () => {
  const source = page('starsea-travel/islands');
  assert.ok(source.includes('星海地图'));
  assert.match(source, /landing\.name.*landing\.quantity/);
  assert.ok(source.includes("'/guides/islets/?id=' + island.id"));
  checkRoute('islets');
  checkRoute('islets', '?id=123');
});
