import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { readCreatures } from "./build-web-static.mjs";
import { catalogPageRows, catalogPageSize } from "../src/lib/catalog-page.ts";
import {
  creatureQuality, creatureScoreLabel, creatureSizeLabel, filterCreatures, sortCreatures,
} from "../apps/uni/src/shared/creatures.ts";
import { resolveLegacyPath, toLegacyUrl } from "../apps/uni/src/shared/routes.ts";

const creatures = readCreatures();
const koi = creatures.find(({ id }) => id === 41001);

test("1780800 生物保留首页范围、配置展示编号和星积分", () => {
  assert.equal(creatures.length, 322);
  assert.equal(creatures.filter(animal => animal.inHomepageCodex).length, 269);
  assert.equal(koi.creatureDisplayNumber.number, 1);
  assert.equal(koi.codexStarScores.rank, 2);
});

test("按名称、英文名、ID 和展示编号检索，可叠加筛选", () => {
  for (const keyword of ["三色锦鲤", "calico KOI", "41001", "001"]) {
    assert.ok(filterCreatures(creatures, { keyword }).includes(koi));
  }
  const filters = {
    keyword: "calico 41001", category: "河鱼", quality: "紫色", region: "禾夏H83区星屿特产",
    time: "全天", weather: "任意天气", season: "春季", collect: "done",
  };
  const marked = id => id === koi.id;
  assert.deepEqual(filterCreatures(creatures, filters, marked), [koi]);
  for (const [key, value] of Object.entries({
    keyword: "饱饱鲈", category: "海鱼", quality: "金色", region: "全地区",
    time: "白天", weather: "雪天", season: "未知", collect: "missing",
  })) {
    assert.deepEqual(filterCreatures(creatures, { ...filters, [key]: value }, marked), [], key);
  }
  const seasonal = creatures.find(animal => animal.season === "春季、夏季");
  assert.deepEqual(filterCreatures([seasonal], { season: "夏季" }), [seasonal]);
  assert.deepEqual(filterCreatures([seasonal], { season: "冬季" }), []);
  assert.deepEqual(filterCreatures([seasonal], { season: "冬季、夏季" }), [seasonal]);
});

test("H5 顶栏工具使用原站 SVG，星海静态页保留宝箱来源说明", () => {
  const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
  const svgs = source => [...source.matchAll(/<svg\b[\s\S]*?<\/svg>/g)]
    .map(([svg]) => svg.replace(/\s+/g, " ").replace(/\s*>/g, ">"));
  const originals = svgs(read("../src/components/Tools.astro"));
  const app = svgs(read("../apps/uni/src/components/WikiIcon.vue"));
  assert.deepEqual(app.slice(0, 4), originals);
  const travel = read("../dist-h5/starsea-travel/index.html");
  assert.doesNotMatch(travel, /地图标出禾夏|资源表共收录/);
  assert.match(travel, /href="\/starsea-travel\/islands\/"[^>]*>岛屿列表/);
  const islands = read("../dist-h5/starsea-travel/islands/index.html");
  assert.match(islands, /丰饶宝箱的岛屿对应关系/);
});

test("H5 使用浏览器可加载的相对路径导入分享图渲染器", () => {
  const assets = new URL("../dist-h5/assets/", import.meta.url);
  const share = readdirSync(assets).find(name => name.startsWith("src-scripts-share-image."));
  assert.ok(share);
  assert.match(readFileSync(new URL(share, assets), "utf8"), /import\(["']\.\/[^"']*html2canvas/);
});

test("默认排序优先显示首页图鉴范围，支持名称、品质和收集状态排序", () => {
  const records = [
    { ...koi, id: 1, name: "丙", inHomepageCodex: false, codexStarScores: undefined },
    { ...koi, id: 2, name: "乙", codexStarScores: { ...koi.codexStarScores, rank: 0 } },
    { ...koi, id: 3, name: "甲", codexStarScores: { ...koi.codexStarScores, rank: 3 } },
    { ...koi, id: 4, name: "丁" },
  ];
  const ids = animals => animals.map(({ id }) => id);
  assert.deepEqual(ids(sortCreatures(records)), [2, 3, 4, 1]);
  assert.deepEqual(ids(sortCreatures(records, "quality")), [3, 4, 2, 1]);
  assert.deepEqual(ids(sortCreatures(records, "quality", "asc")), [1, 2, 4, 3]);
  assert.deepEqual(ids(sortCreatures(records, "missing", "asc", id => id === 1)), [2, 3, 4, 1]);
  const names = records.map(animal => animal.name).sort((a, b) => a.localeCompare(b, "zh-CN"));
  assert.deepEqual(sortCreatures(records, "name").map(animal => animal.name), names);
  assert.deepEqual(ids(records), [1, 2, 3, 4]);
});

test("品质、体长和星级积分与原站一致", () => {
  assert.deepEqual([0, 2, 3, 1].map(rank => creatureQuality({ dataRevision: 1, rank })?.label),
    ["白色", "紫色", "金色", undefined]);
  assert.equal(creatureSizeLabel(koi.codexSizeRange), "36.00–72.00 厘米");
  assert.equal(creatureScoreLabel(koi.codexStarScores), "1 星 10 分 / 2 星 26 分 / 3 星 46 分");
});

test("动物列表及详情的旧 URL 与 uni 页面互转", () => {
  for (const [web, uni] of [
    ["/creatures/", "/pages/creatures/index"],
    ["/creatures/page/2/", "/pages/creatures/index?page=2"],
    ["/creatures/page/all/", "/pages/creatures/index?page=all"],
    ["/creatures/41001/", "/pages/creatures/detail?id=41001"],
  ]) {
    assert.equal(resolveLegacyPath(web), uni);
    assert.equal(resolveLegacyPath(web.slice(0, -1)), uni);
    assert.equal(toLegacyUrl(uni), web);
  }
  assert.equal(resolveLegacyPath("/creatures/not-an-id/"), undefined);
  assert.equal(resolveLegacyPath("/creatures/41001/other"), undefined);
  assert.equal(toLegacyUrl("/pages/creatures/detail"), undefined);
  assert.equal(toLegacyUrl("/pages/creatures/detail?id=x"), undefined);
});

test("生物分页与全量视图共用 Astro 的顺序和每页条数", () => {
  const all = catalogPageRows(creatures, "all");
  const pages = Array.from({ length: Math.ceil(all.length / catalogPageSize) }, (_, index) => catalogPageRows(creatures, index + 1));
  assert.equal(pages[0].length, 48);
  assert.deepEqual(pages.flat(), all);
});
