import assert from 'node:assert/strict';
import test from 'node:test';
import { recipeIngredients } from '../apps/uni/src/shared/cooking-calculator.ts';
import { compareCookingValues, estimateCookingValue, compareFurnitureValues, furnitureValue } from '../src/lib/cooking-value.ts';
import { filterPillValue } from '../apps/uni/src/shared/filters.ts';
import { registerHooks } from 'node:module';

const hooks = registerHooks({ resolve(name, context, next) {
  return next(name.startsWith('./') && !name.endsWith('.ts') ? `${name}.ts` : name, context);
} });
const { buildFilterRows } = await import('../src/lib/filter-options.ts');
hooks.deregister();

test('菜肴图鉴保留原排序，价格、利润、性价比均先降序再升序', () => {
  const pills = buildFilterRows('cooking', [{ quality: '蓝色', stamina: '40' }]).find(row => row.dim === 'sort').pills;
  assert.deepEqual(pills.map(p => p.field), ['id', 'name', 'quality', 'stamina', 'missing', 'proficiency', 'price', 'cost', 'profit', 'profitRate', 'value']);
  for (const pill of pills.slice(-5)) {
    const desc = filterPillValue(pill);
    assert.equal(desc, `${pill.field}:desc`);
    assert.equal(filterPillValue(pill, desc), `${pill.field}:asc`);
  }
});

test('选材按默认食材或用户选择估价，区分成本和收购价，缺价及同值保持稳定', () => {
  const recipe = { ingredients: [{ slot: 1, defaultId: 3, qty: 2, options: [1, 48004, 3].map(itemId => ({ itemId })) }] };
  const prices = { ingredientPrices: { 1: 20, 3: 10 }, ingredientBuyback: { 1: 16, 3: 10 } };
  const estimate = (choice, bonus) => estimateCookingValue(40, recipeIngredients(recipe, prices, choice).map(group => group.current), bonus);
  assert.equal(estimate(undefined, 0).price, 20);
  assert.equal(estimate({ 1: 0 }, 0).profit, -8);
  assert.equal(estimate({ 1: 0 }, 0).profitRate, -0.2);
  assert.equal(estimate(undefined, 0).coinsPerStamina, 0.5);
  assert.equal(estimate({ 1: 0 }, 0).coinsPerStamina, 1);
  for (const points of [undefined, 0, -1]) {
    assert.equal(estimateCookingValue(points, [{ cost: 20, baseValue: 4 }], 0).coinsPerStamina, undefined);
  }
  assert.equal(estimate({ 1: 0 }, 2500).coinsPerStamina, 1);
  const items = [undefined, 0, -8, 0, 8, undefined].map((value, i) => ({ value, i }));
  const order = dir => [...items].sort((a, b) => compareCookingValues(a.value, b.value, dir)).map(item => item.i);
  assert.deepEqual(order(1), [2, 1, 3, 4, 0, 5]);
  assert.deepEqual(order(-1), [4, 1, 3, 2, 0, 5]);
});

test('家具用材料单价和数量计算成本，缺价与不可制作均不当作零利润', () => {
  const fields = buildFilterRows('furniture', []).find(row => row.dim === 'sort').pills.map(p => p.field);
  for (const key of ['price', 'cost', 'profit', 'profitRate']) assert.ok(fields.includes(key));
  const prices = { 1: 12, 2: 0, 3: 10, 4: 5, 5: 2 };
  const mats = [{ id: 5, qty: 5 }];
  const item = id => furnitureValue({ id, craftable: true, mats }, prices);
  assert.deepEqual(item(1), { craftable: true, price: 12, cost: 10, profit: 2, profitRate: 0.2 });
  assert.deepEqual(furnitureValue({ id: 1, craftable: true, price: 12, mats: [{ id: 5, qty: 5, price: 2 }] }), item(1));
  assert.equal(furnitureValue({ id: 1, craftable: true, mats: [{ id: 5, qty: 5 }] }).cost, undefined);
  assert.equal(furnitureValue({ id: 1, craftable: true, mats: [{ id: 2, qty: 1 }] }, prices).profitRate, undefined);
  const rows = [furnitureValue({ id: 4, mats }, prices), item(99), item(1), item(3), item(2)];
  for (const field of ['profit', 'profitRate']) {
    const order = dir => rows.toSorted((a, b) => compareFurnitureValues(a, b, field, dir)).map(row => row.price);
    assert.deepEqual(order(1), [0, 10, 12, undefined, 5]);
    assert.deepEqual(order(-1), [12, 10, 0, undefined, 5]);
  }
});
