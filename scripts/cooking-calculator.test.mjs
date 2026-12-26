import assert from "node:assert/strict";
import { test } from "node:test";
import { deflateRawSync } from "node:zlib";
import { registerHooks } from "node:module";
import "./build-wiki-data.mjs";
import map from "../public/data/starsea-map.json" with { type: "json" };
import { buildCookingCalculator, calculatorRows, fullCalculatorRows } from "../apps/uni/src/shared/cooking-calculator.ts";
import { estimateCookingValue, formatCookingProfit } from "../src/lib/cooking-value.ts";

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
      const estimate = dish => estimateCookingValue(dish.baseStamina?.points, dish.slots.map(slot => slot.options[0]), bonus);
      assert.deepEqual(estimate(row), estimate(original));
    }
  }
});

test("仅商店食材按商品 ID 取最低有效售价，保留可采集材料和其他来源的收购价", async () => {
  const { ingredientPrices } = await import("../src/lib/cooking-prices.ts");
  const base = { 1: 2, 2: 2, 3: 3, 4: 4, 5: 5 };
  const sources = ["格连商店购买", "格连商店购买", "格连商店购买；采集", "种植获得", "采集；花朵培育"];
  const materials = Object.fromEntries(sources.map((source, index) => [index + 1, { name: "同名食材", source }]));
  const rows = [[1, 12], [1, 10], [1, 0], [2, -1], [3, 18], [6, 20]].map(([itemId, rawField10]) => ({ itemId, rawField10 }));
  const prices = ingredientPrices(base, materials, rows);
  assert.deepEqual(prices, { 1: 10, 3: 3, 4: 4, 5: 5 });
  assert.equal(base[1], 2);
  const ingredients = [{ slot: 1, qty: 3, options: [{ itemId: 1, name: "食材" }] }];
  const [{ slots }] = fullCalculatorRows({ recipes: [{ ingredients }] }, { ingredientPrices: prices, ingredientBuyback: base });
  assert.equal(slots[0].options[0].cost, 30);
  assert.equal(slots[0].options[0].baseValue, 6);
  assert.equal(estimateCookingValue(10, [{ cost: prices[2], baseValue: 2 }], 1000), undefined);
  assert.equal(estimateCookingValue(10, [{ cost: 10 }], 1000), undefined);
});

test("实际菜谱中肉、蛋、奶按购买价，种植和采集按收购价，熟练度只计一次", () => {
  const { cooking, cookingValue } = buildVersionedModel(map);
  for (const id of [2000050, 2000051, 2000052]) assert.equal(cookingValue.ingredientPrices[id], 10);
  const index = buildCookingCalculator(cooking, cookingValue);
  for (const rows of [fullCalculatorRows(cooking, cookingValue), calculatorRows(json(index))]) {
    for (const [name, costs, base] of [["花果罐罐奶", [10, 2], 4], ["肉饼蒸蛋", [10, 10], 4], ["烤米布丁", [6, 10], 8],
      ["梦幻草莓奶蛋糕", [10, 10, 6, 300], 310], ["和煦花果茶", [2, 2], 4]]) {
      const row = rows.find(dish => dish.name === name);
      const actual = row.slots.map(slot => slot.options[0]);
      assert.deepEqual(actual.map(item => item.cost), costs, name);
      const total = costs.reduce((sum, value) => sum + value, 0);
      for (const [star, percent] of [0, 10, 15, 20].entries()) {
        const estimate = estimateCookingValue(10, actual, index.proficiencyBonuses[star]);
        const price = base * (100 + percent) / 100;
        assert.equal(estimate.cost, total);
        assert.equal(estimate.price, price);
        assert.equal(estimate.coinsPerStamina, total / 10);
        assert.equal(estimate.profit, price - total);
        if (price < total) assert.equal(formatCookingProfit(estimate.profit), String(Number((price - total).toFixed(2))));
      }
    }
    const milk = rows.find(dish => dish.name === "花果罐罐奶");
    const fruit = milk.slots[1].options.find(option => option.price > 2);
    const changed = estimateCookingValue(10, [milk.slots[0].options[0], fruit], 0);
    assert.equal(changed.price, 2 + fruit.price);
    assert.equal(changed.cost, 10 + fruit.price);
    assert.equal(changed.coinsPerStamina, (10 + fruit.price) / 10);
    assert.equal(changed.profit, -8);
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

test("新清单并发访问只取一张菜价表，旧清单刷新后仍可单独读取原始数据", async () => {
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
        if (path === "/data/manifest.json") return { schemaVersion: 1, dataVersion: "1", hash: "aaaaaaaaaa", basePath, files, cookingSplitPrices: !legacy };
        calls.push(path);
        return { path };
      };
      const api = await import(`../apps/uni/src/shared/data.ts?dish=${legacy}`);
      const [data, repeat] = await Promise.all([api.loadCookingCalculator(), api.loadCookingCalculator()]);
      assert.equal(data, repeat);
      if (legacy) {
        assert.equal(data, undefined);
        await Promise.all([api.loadVersionedData("cooking"), api.loadVersionedData("cookingValue")]);
        assert.deepEqual(calls, ["/data/manifest.json?cookingSplitPrices=1", basePath + "/cooking.json", basePath + "/prices.json"]);
      } else assert.deepEqual(calls, [basePath + "/cooking-calculator.json"]);
    }
    // 微信真机预览期间线上清单可能还没有更新，不能用旧价覆盖新包。
    const files = { home: "home.json", furnitureChunks: [], appearanceChunks: [], cookingCalculator: "cooking-calculator.json" };
    const old = { schemaVersion: 1, dataVersion: "1", hash: "aaaaaaaaaa", basePath: "/data/v/aaaaaaaaaa", files };
    const local = { options: [{ name: "奶", price: 10, cost: 10, baseValue: 2 }] };
    const fresh = { ...old, hash: "bbbbbbbbbb", basePath: "/data/v/bbbbbbbbbb", cookingSplitPrices: true };
    for (const interim of [false, true]) {
      const calls = [];
      globalThis.fetchDish = async path => {
        calls.push(path);
        if (path === "/data/manifest.json") return { ...old, cookingShopPrices: interim };
        if (path === "/data/manifest.json?cookingSplitPrices=1") return fresh;
        if (path === fresh.basePath + "/cooking-calculator.json") return local;
        throw new Error(path);
      };
      const h5 = await import(`../apps/uni/src/shared/data.ts?dish=h5-stale-${interim}`);
      assert.deepEqual(await Promise.all([h5.loadCookingCalculator(), h5.loadCookingCalculator()]), [local, local]);
      assert.equal(calls.length, 3);
    }
    globalThis.__WIKI_STARTER__ = {
      manifest: fresh,
      compatible: [], compressed: { [files.cookingCalculator]: deflateRawSync(JSON.stringify(local)).toString("base64") },
    };
    globalThis.uni = { base64ToArrayBuffer: value => Uint8Array.from(Buffer.from(value, "base64")).buffer };
    globalThis.fetchDish = async path => path === "/data/manifest.json" ? old : { options: [{ name: "奶", price: 2, cost: 2 }] };
    const wxApi = await import("../apps/uni/src/shared/data.ts?dish=wx-old-remote");
    await wxApi.loadManifest();
    assert.deepEqual(await wxApi.loadCookingCalculator(), local);
    let resolveManifest;
    const pending = new Promise(resolve => { resolveManifest = resolve; });
    globalThis.fetchDish = async path => path === "/data/manifest.json" ? pending : { options: [{ name: "奶", price: 2, cost: 2 }] };
    const cold = await import("../apps/uni/src/shared/data.ts?dish=wx-delayed");
    const first = cold.loadCookingCalculator();
    assert.deepEqual(await first, local);
    resolveManifest({ ...old, cookingShopPrices: true });
    await pending;
    assert.deepEqual(await cold.loadCookingCalculator(), local);
  } finally {
    hooks.deregister();
    delete globalThis.fetchDish;
    delete globalThis.__WIKI_STARTER__;
    delete globalThis.uni;
  }
});
