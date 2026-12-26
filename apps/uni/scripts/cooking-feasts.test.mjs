import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { computed, reactive, ref, shallowRef, watch } from 'vue';
import { parse } from 'vue/compiler-sfc';
import recipes from '../../../public/data/cooking.json' with { type: 'json' };
import guide from '../../../public/data/field/cooking.json' with { type: 'json' };
import { compareCookingValues, estimateCookingValue } from '../../../src/lib/cooking-value.ts';
import { recipeIngredients } from '../src/shared/cooking-calculator.ts';
import { linkFeasts } from '../src/pages/cooking/feasts.ts';
import { resolveLegacyPath, toLegacyUrl } from '../src/shared/routes.ts';

const source = readFileSync(new URL('../src/pages/cooking/index.vue', import.meta.url), 'utf8');

test('旧版饮品的双向关联和同类盛宴保留，缺少目标时隐藏关联', () => {
  const cards = linkFeasts(recipes);
  const expected = {
    漫香果麦奶: ['绚烂果汁', '恬恬米果酿', '禾夏果一杯', '塔法果一杯', '树果一号派对'],
    珍蔬麦饮: ['青蔬果汁', '多彩萃蔬汁', '烈火萝萝'],
    绵绵麦奶: ['禾夏米麦奶', '禾夏果米酿', '甘蔬米酪'],
    莓莓花乳: ['花果罐罐奶'],
  };
  for (const [name, sources] of Object.entries(expected)) {
    const product = cards.find(row => row.name === name);
    assert.deepEqual(product.origins.map(row => row.name).sort(), sources.sort());
    for (const ref of product.origins) {
      const base = recipes.find(row => row.id === ref.id);
      assert.deepEqual(cards.find(row => row.id === base.id).advances, [{ id: product.id, name }, { id: 2140027, name: '奇迹盛宴畅饮桶' }]);
      assert.equal(linkFeasts([base])[0].advances.length, 0);
    }
  }
});

test('旧版快照全部 43 条进阶均可双向跳转，包含跨菜类、同品质及多来源', () => {
  const cards = linkFeasts(recipes);
  const pairs = cards.flatMap(r => r.advances.filter(t => t.id !== r.feast?.id).map(t => [r.id, t.id]));
  assert.equal(pairs.length, 43);
  assert.equal(new Set(pairs.map(([, target]) => target)).size, 23);
  assert.deepEqual(pairs.sort(), cards.flatMap(r => r.origins.map(s => [s.id, r.id])).sort());
  const dish = name => cards.find(r => r.name === name);
  assert.deepEqual(dish('肉饼蒸蛋').advances.map(r => r.name), ['胡萝卜炖肉', '奇迹盛宴瓦罐汤']);
  assert.deepEqual(dish('胡萝卜炖肉').origins.map(r => r.name), ['肉饼蒸蛋']);
  assert.deepEqual(dish('多果流彩捞饭').origins.map(r => r.name).sort(), ['谷物粥', '菠萝烩饭'].sort());
});

test('新版按配方编号更新，支持连续进阶与多个来源，不恢复旧关系或生成悬空链接', () => {
  const rows = [
    { id: 2110091, name: '甲', productId: 1, advanceRecipeId: 8 },
    { id: 2110077, name: '乙', productId: 8, advanceRecipeId: 8 },
    { id: 8, name: '丙', productId: 9, advanceRecipeId: 9 },
    { id: 9, name: '丁', productId: 10, advanceRecipeId: null },
  ];
  const [a, b, c, d] = linkFeasts(rows);
  assert.deepEqual(a.advances, [{ id: 8, name: '丙' }]);
  assert.deepEqual(b.advances, a.advances);
  assert.deepEqual(c.origins.map(x => x.name), ['甲', '乙']);
  assert.deepEqual(c.advances, [{ id: 9, name: '丁' }]);
  assert.deepEqual(d.origins, a.advances);
  assert.deepEqual(linkFeasts(rows.slice(0, 2))[0].advances, []);
  assert.ok(linkFeasts(rows.map(r => ({ ...r, advanceRecipeId: null }))).every(r => !r.advances.length && !r.origins.length));
});

test('每张卡仅关联同菜类的盛宴，按成品查配方，链接与当前图鉴一致', () => {
  const cards = linkFeasts(recipes);
  assert.equal(cards.filter(row => row.feast).length, 154);
  assert.equal(new Set(cards.flatMap(row => row.feast ? row.feast.id : [])).size, 8);
  for (const card of cards) {
    const group = guide.categories.find(row => row.name === card.dishTags[0]);
    assert.ok(group);
    if (card.isMiracle || group.miracleProductId === null) {
      assert.equal(card.feast, undefined);
      assert.equal(card.feastCategory, card.isMiracle ? card.dishTags[0] : undefined);
      continue;
    }
    const target = recipes.find(row => row.productId === group.miracleProductId);
    assert.ok(target.isMiracle);
    assert.deepEqual(card.feast, { id: target.id, name: target.name });
    const href = '/cooking/#recipe-' + card.feast.id;
    assert.equal(toLegacyUrl(resolveLegacyPath(href)), href);
  }
  const source = recipes.find(row => row.id === 2110024);
  const target = recipes.find(row => row.id === 2140027);
  assert.equal(linkFeasts([source])[0].feast, undefined);
  assert.equal(linkFeasts([source, { ...target, dishTags: ['甜点'] }])[0].feast, undefined);
  assert.equal(linkFeasts([source, { ...target, name: '新名称' }])[0].feast.name, '新名称');
});

test('盛宴卡缺少食材时说明资料范围，不影响普通食材与神秘菜肴', () => {
  const slots = readFileSync(new URL('../src/components/RecipeSlots.vue', import.meta.url), 'utf8');
  const script = parse(slots).descriptor.scriptSetup.content.replace(/^import .*$/gm, '');
  const mount = Function('computed', 'asset', 'defineProps', 'defineEmits', stripTypeScriptTypes(script) + '\nreturn requirements.value;');
  for (const recipe of linkFeasts(recipes)) {
    const labels = mount(computed, name => name, () => ({ recipe }), () => {});
    if (recipe.isMiracle) assert.deepEqual(labels, [recipe.dishTags[0] + '类盛宴 · 暂无固定配方资料']);
    else assert.deepEqual(labels, (recipe.summary || '自定义食材探索').replace(/ ×/g, '×').split('；'));
  }
});

test('盛宴弹窗保留已选食材、星级实时售价和排序，普通卡片不另读工具', () => {
  const script = parse(source).descriptor.scriptSetup.content.replace(/^import .*$/gm, '').split('// #ifdef MP-WEIXIN')[0];
  const stars = ref(1);
  const dish = recipes.find(row => row.id === 2110024);
  const rows = recipes.map(row => ({ ...row, category: row.dishTags[0], ingredients: row === dish ? [
    { slot: 1, qty: 2, defaultId: 1, options: [{ itemId: 1, name: '苹果' }, { itemId: 2, name: '鲜花' }] },
  ] : [] }));
  const calls = [];
  const deps = { ref, shallowRef, computed, watch, reactive, linkFeasts, recipeIngredients, compareCookingValues, estimateCookingValue,
    getCurrentInstance: () => null, asset: name => name, onLoad: () => {}, itemQuality: () => undefined,
    isCollected: () => true, effectiveCookingStar: () => stars.value, state: { cookingStars: {} },
    searchTerms: query => query ? [query] : [], matchesTerms: ([term], name) => name.includes(term), facetMatches: (q, v) => q === v,
    useCatalogFeed: (_, visible, page, size) => ({ locate: index => { page.value = Math.floor(index / size) + 1; calls.push(visible.value[index].id); }, afterRender: cb => cb() }),
    scrollToAnchor: anchor => calls.push(anchor) };
  const vm = Function(...Object.keys(deps), stripTypeScriptTypes(script) + '\nreturn { data, prices, choose, dish, showRecipe, preview, previousDishes, keyword, filters, page, visible };')(...Object.values(deps));
  vm.data.value = { recipes: rows };
  vm.prices.value = { ingredientPrices: { 1: 3, 2: 7 }, ingredientBuyback: { 1: 2, 2: 5 }, proficiencyBonuses: [0, 1000, 1500, 2000] };
  const estimate = () => vm.dish(dish.id).estimate.value;
  assert.equal(estimate().price, 4);
  vm.choose(dish.id, 1, 1);
  assert.equal(estimate().price, 10);
  stars.value = 3;
  assert.equal(estimate().price, 11.5);
  assert.equal(estimate().profit, -2.5);
  vm.keyword.value = dish.name;
  vm.filters.value = { sort: 'recipeId:asc', appliance: dish.appliance };
  vm.showRecipe(2140027);
  assert.deepEqual(calls, []);
  assert.equal(vm.preview.value.id, 2140027);
  vm.showRecipe(2110115);
  assert.equal(vm.preview.value.id, 2110115);
  vm.showRecipe(-1);
  assert.equal(vm.preview.value.id, 2110115);
  vm.showRecipe(dish.id);
  assert.equal(vm.preview.value.id, dish.id);
  vm.showRecipe(2140027);
  assert.deepEqual(vm.previousDishes.value, []);
  vm.showRecipe(dish.id);
  assert.deepEqual(vm.previousDishes.value, [2140027]);
  assert.equal(vm.keyword.value, dish.name);
  assert.equal(vm.filters.value.appliance, dish.appliance);
  assert.equal(vm.filters.value.sort, 'recipeId:asc');
  assert.equal(vm.page.value, 1);
  assert.equal(estimate().price, 11.5);
  assert.doesNotMatch(source, /fieldCooking|estimatePrice|拾光收藏|progress\.done/);
  assert.match(source, /<\/CatalogFilters>\s*<CatalogRewards kind="cooking" \/>/);
  assert.match(source, /<RecipeCard preview/);
});

test('菜肴卡片只显示摘要和星级，列表和详情共用选材估价并支持进阶跳转', () => {
  const card = readFileSync(new URL('../src/components/RecipeCard.vue', import.meta.url), 'utf8');
  const list = source.match(/<RecipeCard v-for=[\s\S]*?\/>/)[0];
  assert.match(list, /:groups="list \? dish\(recipe.id\).groups.value : undefined"/);
  assert.match(list, /:estimate="list \? dish\(recipe.id\).estimate.value : undefined"/);
  assert.match(list, /@choose=.*choose\(recipe.id, slot, index\)/);
  assert.match(list, /@open="showRecipe"/);
  assert.match(card, /inline-link @follow="\$emit\('open', recipe.id\)"/);
  assert.match(card, /<RecipeSlots v-if="groups"/);
  assert.match(card, /<CookingStars :id="recipe.id"/);
  assert.match(card, /<ItemUsesButton .*:id="recipe.productId"/);
  assert.match(source, /<RecipeCard preview related[\s\S]*?@open="showRecipe"/);
  assert.match(source, /showRecipe\(visible.value\[index\].id\)/);
  const astro = readFileSync(new URL('../../../src/pages/cooking/index.astro', import.meta.url), 'utf8');
  assert.doesNotMatch(astro.match(/<Card\s[\s\S]*?<\/Card>/)[0], /recipe.summary|进阶物|进阶来源/);
  assert.match(astro, /role="dialog"[\s\S]*?进阶物[\s\S]*?进阶来源/);
});
