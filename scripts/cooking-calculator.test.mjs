import assert from "node:assert/strict";
import { test } from "node:test";
import { registerHooks } from "node:module";
import "./build-wiki-data.mjs";
import map from "../public/data/starsea-map.json" with { type: "json" };
import { buildCookingCalculator, calculatorRows, fullCalculatorRows } from "../apps/uni/src/shared/cooking-calculator.ts";
import { estimateCookingValue } from "../src/lib/cooking-value.ts";

const { buildVersionedModel } = await import("./wiki-data-model.mjs");
const json = value => JSON.parse(JSON.stringify(value));

test("菜肴索引保留全部筛选、搜索、候选顺序、成本与各星级售价", () => {
  const { cooking, cookingValue } = buildVersionedModel(map);
  const index = json(buildCookingCalculator(cooking, cookingValue));
  assert.ok(Buffer.byteLength(JSON.stringify(index)) < Buffer.byteLength(JSON.stringify(cooking)) / 5);
  assert.equal(new Set(index.options.map(option => JSON.stringify(option))).size, index.options.length);
  assert.equal(new Set(index.optionGroups.map(group => group.join(","))).size, index.optionGroups.length);
  const rows = calculatorRows(index);
  const full = fullCalculatorRows(cooking, cookingValue);
  assert.equal(rows.length, full.length);
  assert.deepEqual(index.proficiencyBonuses, cookingValue.proficiencyBonuses);
  for (const [i, row] of rows.entries()) {
    const original = full[i];
    for (const field of ["id", "productId", "name", "en", "icon", "category", "appliance", "clientTierCn", "productQualityRank", "inHomepageCodex"]) {
      assert.equal(row[field], original[field]);
    }
    assert.equal(row.baseStamina?.points, original.baseStamina?.points);
    for (const field of ["effects", "nameVariants"]) assert.deepEqual(row[field], original[field].map(({ name }) => ({ name })));
    assert.deepEqual(row.slots, json(original.slots.map(({ slot, rule, fixed, options }) => ({
      slot, rule, fixed: fixed || undefined, options: options.map(({ itemId, ...option }) => option),
    }))));
    for (const bonus of index.proficiencyBonuses) {
      const estimate = dish => estimateCookingValue(dish.baseStamina?.points, dish.slots.map(slot => slot.options[0]?.cost), bonus);
      assert.deepEqual(estimate(row), estimate(original));
    }
  }
});

test("相同候选列表复用，数量、同价默认项、未知价格与禁用项按原规则处理", () => {
  const options = [48004, 48005, 3, 2, 1].map(itemId => ({ itemId, name: String(itemId) }));
  const ingredients = [[1, 2], [1, 2], [2, 1], [1, 1]].map(([qty, defaultId], slot) => ({ qty, defaultId, options, slot }));
  const data = { recipes: [{ effects: [], nameVariants: [], ingredients }] };
  const [{ slots }] = calculatorRows(json(buildCookingCalculator(data, { ingredientPrices: { 1: 5, 2: 5 } })));
  assert.equal(slots[0].options, slots[1].options);
  assert.deepEqual(slots[0].options.map(o => o.name), ["2", "1", "3"]);
  assert.deepEqual(slots[2].options.map(o => o.cost), [10, 10, undefined]);
  assert.deepEqual(slots[3].options.map(o => o.name), ["1", "2", "3"]);
});

test("新清单并发访问只请求一个菜肴文件，旧清单保留双文件读取", async () => {
  const hooks = registerHooks({ resolve(name, context, next) {
    if (context.parentURL?.includes("/apps/uni/src/shared/")) {
      if (name === "./http") return { url: "data:text/javascript,export const fetchJson=path=>globalThis.fetchDish(path)", shortCircuit: true };
      if (name === "./performance" || name === "./data-cache") return next(name + ".ts", context);
    }
    return next(name, context);
  } });
  try {
    for (const legacy of [true, false]) {
      const calls = [];
      const files = { home: "home.json", furnitureChunks: [], appearanceChunks: [], cooking: "cooking.json", cookingValue: "prices.json" };
      if (!legacy) files.cookingCalculator = "cooking-calculator.json";
      const basePath = "/data/v/aaaaaaaaaa";
      globalThis.fetchDish = async path => {
        if (path === "/data/manifest.json") return { schemaVersion: 1, dataVersion: "1", hash: "aaaaaaaaaa", basePath, files };
        calls.push(path);
        return { path };
      };
      const api = await import(`../apps/uni/src/shared/data.ts?dish=${legacy}`);
      const [data, repeat] = await Promise.all([api.loadCookingCalculator(), api.loadCookingCalculator()]);
      assert.equal(data, repeat);
      if (legacy) {
        assert.equal(data, undefined);
        await Promise.all([api.loadVersionedData("cooking"), api.loadVersionedData("cookingValue")]);
        assert.deepEqual(calls, [basePath + "/cooking.json", basePath + "/prices.json"]);
      } else assert.deepEqual(calls, [basePath + "/cooking-calculator.json"]);
    }
  } finally { hooks.deregister(); delete globalThis.fetchDish; }
});
