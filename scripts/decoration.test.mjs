import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { decorationChoices } from "../apps/uni/src/shared/decoration.ts";
import { designAcquisitionList, designMaterialList } from "../src/lib/decoration-materials.ts";

// 直接使用源数据，避免依赖上一次构建的版本目录。
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name.startsWith("@/")) name = new URL("../src/" + name.slice(2), import.meta.url).href;
    if (context.parentURL?.endsWith(".ts") && name.startsWith(".") && !/\.\w+$/.test(name)) name += ".ts";
    return next(name, context);
  },
  load(url, context, next) {
    return next(url, url.endsWith(".json") ? { ...context, importAttributes: { type: "json" } } : context);
  },
});
const { loadDecorationGuide } = await import("../src/lib/decoration.ts");
hooks.deregister();
const { candidates, items } = loadDecorationGuide();

test("蒸海鲜按成品合计烹饪数量，链接菜谱且不锁定替换食材", () => {
  const item = items[2010028];
  assert.equal(item.name, "蒸海鲜");
  assert.ok(candidates.炖菜.includes(item.id));
  const rows = [{ item, qty: 2 }, { item, qty: 3 }];
  assert.deepEqual(designMaterialList(rows), []);
  assert.deepEqual(designAcquisitionList(rows), [
    { name: "蒸海鲜", qty: 5, source: "烹饪", recipeHref: "/cooking/#recipe-2110028" },
  ]);
});

test("菜肴与制作家具、外购品混选时分别汇总，未选择的条目不计入", () => {
  const furniture = Object.values(items).find(item => item.craftable && item.materials.length && !item.recipeId);
  const bought = Object.values(items).find(item => !item.craftable && item.sources.length);
  const rows = [{ item: furniture, qty: 2 }, { item: bought, qty: 1 }, { item: items[2010028], qty: 1 }, { qty: 4 }];
  assert.deepEqual(designMaterialList(rows), designMaterialList(rows.slice(0, 1)));
  assert.deepEqual(designAcquisitionList(rows).map(row => row.source), [bought.sources.join("；"), "烹饪"]);
});

test("微信 picker 保留完整食物候选和菜名", () => {
  const choices = decorationChoices(candidates.食物, items, []);
  assert.ok(choices.length > 60);
  assert.equal(choices.length, candidates.食物.length);
  assert.ok(choices.find(choice => choice.value === 2010028).pickerLabel.includes("蒸海鲜"));
});
