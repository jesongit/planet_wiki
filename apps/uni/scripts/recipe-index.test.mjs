import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { restoreRecipes } from '../src/shared/recipe-index.ts';
import { fullCalculatorRows } from '../src/shared/cooking-calculator.ts';

test('精简菜肴索引还原全部食材候选、默认配方、检索字段与图鉴资料', () => {
  const manifest = JSON.parse(readFileSync('dist-h5/data/manifest.json', 'utf8'));
  const load = key => JSON.parse(readFileSync('dist-h5' + manifest.basePath + '/' + manifest.files[key], 'utf8'));
  const full = load('cooking');
  const index = load('cookingIndex');
  assert.ok(JSON.stringify(index).length < JSON.stringify(full).length / 3);
  const restored = restoreRecipes(index);
  assert.equal(restoreRecipes(full), full);
  const expected = (row, original) => {
    if (row && typeof row === 'object') {
      if (Array.isArray(row)) assert.equal(row.length, original.length);
      for (const [key, value] of Object.entries(row)) expected(value, original[key]);
    } else assert.equal(row, original);
  };
  expected(restored, full);
  const prices = load('cookingValue');
  const select = data => fullCalculatorRows(data, prices).map(row => row.slots.map(s => s.options.map(o => [o.name, o.icon, o.price])));
  assert.deepEqual(select(restored), select(full));
});
