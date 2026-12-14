import assert from 'node:assert/strict';
import test from 'node:test';
import { recipeIngredients } from '../apps/uni/src/shared/cooking-calculator.ts';
import { compareCookingValues, estimateCookingValue } from '../src/lib/cooking-value.ts';
import { filterPillValue } from '../apps/uni/src/shared/filters.ts';
import { registerHooks } from 'node:module';

const hooks = registerHooks({ resolve(name, context, next) {
  return next(name.startsWith('./') && !name.endsWith('.ts') ? `${name}.ts` : name, context);
} });
const { buildFilterRows } = await import('../src/lib/filter-options.ts');
hooks.deregister();

test('菜肴图鉴保留原排序，价格、利润、性价比均先降序再升序', () => {
  const pills = buildFilterRows('cooking', [{ quality: '蓝色', stamina: '40' }]).find(row => row.dim === 'sort').pills;
  assert.deepEqual(pills.map(p => p.field), ['id', 'name', 'quality', 'stamina', 'missing', 'proficiency', 'price', 'profit', 'value']);
  for (const pill of pills.slice(-3)) {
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
  assert.equal(estimate({ 1: 0 }, 2500).coinsPerStamina, 1);
  const items = [undefined, 0, -8, 0, 8, undefined].map((value, i) => ({ value, i }));
  const order = dir => [...items].sort((a, b) => compareCookingValues(a.value, b.value, dir)).map(item => item.i);
  assert.deepEqual(order(1), [2, 1, 3, 4, 0, 5]);
  assert.deepEqual(order(-1), [4, 1, 3, 2, 0, 5]);
});
