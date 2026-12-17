import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolveLegacyPath, stage3Routes, toLegacyUrl } from "../apps/uni/src/shared/routes.ts";
import { homeNavigation, mobileNavigation, navigation } from "../src/lib/navigation.ts";
import { filterCreatures } from "../apps/uni/src/shared/creatures.ts";
import { islandSearch, matchesTerms, searchTerms, searchWiki } from "../apps/uni/src/shared/search.ts";

const { parse } = createRequire(new URL("../apps/uni/package.json", import.meta.url))("vue/compiler-sfc");
const componentSource = name => {
  const dir = ["MarketBoard", "ConsignmentBoard"].includes(name) ? "pages/mutual" : "components";
  return readFileSync(new URL(`../apps/uni/src/${dir}/${name}.vue`, import.meta.url), "utf8");
};
const readJSON = path => JSON.parse(readFileSync(new URL("../dist-h5/data/" + path, import.meta.url), "utf8"));

test("阶段 3A 旧地址与 uni 页面双向匹配，保留查询参数和锚点", () => {
  const cases = [
    ["/", "/pages/index/index"], ["/404.html", "/pages/errors/not-found"],
    ["/creatures/", "/pages/creatures/index"], ["/creatures/?id=41001", "/pages/creatures/index?id=41001"],
    ["/cooking/", "/pages/cooking/index"],
    ["/mutual/", "/pages/mutual/index"], ["/guides/decoration/", "/pages/guides/decoration"],
    ["/starsea-travel/", "/pages/starsea-travel/index"],
    ["/starsea-travel/islands/", "/pages/starsea-travel/islands"],
    ["/gardening/cultivation/", "/pages/gardening/cultivation"],
    ...["gift-boxes", "entertainment", "planet-decorations", "avatars", "titles", "building-blueprints", "ground-designs"]
      .map(kind => [`/${kind}/`, `/pages/catalog/supplemental?view=${kind}`]),
    ...["creatures", "shop"].flatMap(kind => ["2", "all"].map(page =>
      [`/${kind}/page/${page}/`, `/pages/${kind}/index?page=${page}`])),
    ["/neighbors/", "/pages/neighbors/index"], ["/neighbors/?id=1009", "/pages/neighbors/index?id=1009"],
    ...["furniture", "appearance"].flatMap(kind => [
      [`/${kind}/`, `/pages/${kind}/index`],
      [`/${kind}/page/2/`, `/pages/${kind}/index?page=2`],
      [`/${kind}/page/all/`, `/pages/${kind}/index?page=all`],
      [`/${kind}/sets/`, `/pages/${kind}/sets`],
      [`/${kind}/sets/44/`, `/pages/${kind}/set-detail?id=44`],
    ]),
  ];
  for (const [web, uni] of cases) {
    for (const [params, hash] of [["", ""], ["q=%E7%81%AF+test&focus=1200&tag=a&tag=b", "#item-1200"]]) {
      const oldUrl = web + (params ? (web.includes("?") ? "&" : "?") + params : "") + hash;
      const uniUrl = uni + (params ? (uni.includes("?") ? "&" : "?") + params : "") + hash;
      assert.equal(resolveLegacyPath(oldUrl), uniUrl);
      assert.equal(toLegacyUrl(uniUrl), oldUrl);
    }
  }
  assert.equal(toLegacyUrl("/pages/furniture/index?page=nope"), "/furniture/?page=nope");
  assert.equal(resolveLegacyPath("/furniture/page/nope/"), undefined);
  assert.equal(resolveLegacyPath("/neighbors/1009x/"), undefined);
  assert.equal(resolveLegacyPath("/appearance/sets/44/nope"), undefined);
  for (const old of ["/guides/cooking-value", "/guides/cooking-value/"]) {
    const suffix = "?q=%E8%9B%8B&tag=a&tag=b#recipe-2110024";
    assert.equal(resolveLegacyPath(old), "/pages/cooking/index");
    const target = resolveLegacyPath(old + suffix);
    assert.equal(target, "/pages/cooking/index" + suffix);
    assert.equal(toLegacyUrl(target), "/cooking/" + suffix);
  }
  assert.equal(toLegacyUrl("/pages/guides/cooking-value"), undefined);
  assert.equal(resolveLegacyPath("/cooking/2110024/"), undefined);
  assert.equal(resolveLegacyPath("/cooking/#recipe-2110024"), "/pages/cooking/index#recipe-2110024");
  assert.equal(resolveLegacyPath("/furniture/?page=2&focus=1160#item-1160"), "/pages/furniture/index?page=2&focus=1160#item-1160");
});

test("阶段 3A 页面注册齐全，后续专题支持旧地址直达", () => {
  const config = JSON.parse(readFileSync("apps/uni/src/pages.json", "utf8").replace(/^\uFEFF/, ""));
  const pages = [...config.pages, ...config.subPackages.flatMap(({ root, pages }) => pages.map(({ path }) => ({ path: `${root}/${path}` })))];
  assert.equal(pages[0].path, "pages/index/index");
  assert.ok(pages.some(page => page.path === "pages/cooking/index"));
  assert.ok(!pages.some(page => page.path === "pages/guides/cooking-value"));
  for (const menu of [navigation, mobileNavigation, homeNavigation]) {
    assert.ok(!menu.flatMap(group => group.links).some(([, href]) => href.startsWith("/guides/cooking-value")));
  }
  for (const { uni } of stage3Routes) assert.ok(pages.some(({ path }) => "/" + path === uni), uni);
  for (const [, href] of navigation.flatMap(group => group.links)) {
    const path = resolveLegacyPath(href);
    assert.ok(path && pages.some(page => "/" + page.path === path.split("?")[0]), href);
  }
});

test('娱乐用具紧跟礼包，仅出现于图鉴二级菜单', () => {
  for (const menu of [navigation, mobileNavigation]) {
    const group = menu.find(row => row.label === '图鉴');
    const gift = group.links.findIndex(([, href]) => href === '/gift-boxes/');
    assert.notEqual(gift, -1);
    assert.deepEqual(group.links[gift + 1], ['娱乐用具', '/entertainment/']);
    assert.equal(menu.flatMap(row => row.links).filter(([, href]) => href === '/entertainment/').length, 1);
  }
  assert.ok(!homeNavigation.flatMap(row => row.links).some(([, href]) => href === '/entertainment/'));
  const web = '/entertainment/#catalog-90053';
  const uni = '/pages/catalog/supplemental?view=entertainment#catalog-90053';
  assert.equal(resolveLegacyPath(web), uni);
  assert.equal(toLegacyUrl(uni), web);
});

test("旧索引只保留仍开放的日程，开服标题不再显示下线信息", () => {
  const entries = [
    { id: "legacy", name: "旧记录", kind: "redeem-code", py: "" },
    { id: "ms-code-end", name: "旧记录到期", kind: "milestone", py: "" },
    { id: "ms-launch", name: "全平台公测开服 & 旧记录", kind: "milestone", py: "" },
  ];
  assert.deepEqual(searchWiki(entries, "旧记录"), []);
  assert.deepEqual(searchWiki(entries, "开服").map(entry => entry.name), ["全平台公测开服"]);
});

test("全站搜索可混合名称、英文、拼音、ID 和展示编号", () => {
  const koi = { id: 41001, name: "三色锦鲤", py: "ssjl sansejinli", en: "Calico Koi", displayNumber: 1 };
  const duplicate = { id: 410010, name: "其他锦鲤", py: "qtjl qitajinli", en: "Koi", displayNumber: 10 };
  for (const query of ["三色", "calico koi", "Calico 41001", "三色 001", "ss jl", "sansejinli", "id：41001", "#001"]) {
    assert.deepEqual(searchWiki([duplicate, koi], query), [koi], query);
  }
});

test("列表和选择器的首拼匹配覆盖版本数据与市场目录", () => {
  const { hash, files } = readJSON("manifest.json");
  const data = key => readJSON("v/" + hash + "/" + files[key]);
  const market = readJSON("market/catalog.json");
  const koi = data("creatures").find(row => row.name === "三色锦鲤");
  assert.ok(filterCreatures(data("creatures"), { keyword: "SSJL " }).some(row => row.id === koi.id));
  const cases = [
    [data("furnitureIndex"), "花野栖居摇摇椅", "hyqjyyy"],
    [data("furnitureSets"), "麦田拾穗", "mtss"],
    [data("cooking").recipes, "炒鲜蔬", "cxs"],
    [data("neighbors"), "伊佐奇", "yzq"],
    [market.crops.crops, "小麦", "xm"],
    [market.shop.items, "布艺小方凳", "byxfd"],
    [data("consignmentCatalog").items, "小麦", "xm"],
  ];
  for (const [rows, name, initials] of cases) {
    const terms = searchTerms(initials);
    assert.ok(rows.filter(row => matchesTerms(terms, row.name)).some(row => row.name === name), name);
  }
  assert.equal(matchesTerms(searchTerms("yzq 1009"), "伊佐奇", 1009), true);
  assert.equal(matchesTerms(searchTerms("yzq 1009"), "伊佐奇", 1005), false);
  assert.equal(matchesTerms(searchTerms("xm"), "番茄"), false);
  const islands = data("starseaTravel").islands;
  for (const query of ["qtcyzy", "ID：001"]) {
    assert.deepEqual(islands.filter(island => islandSearch(query)(island.id, island.name))
      .map(({ name }) => name), ["且听虫吟之屿"]);
  }
});

test("市场行独立渲染相对时间，保留复制、分享和售罄按钮", () => {
  for (const board of ["MarketBoard", "ConsignmentBoard"]) {
    const source = componentSource(board);
    assert.doesNotMatch(source, /点赞|举报|⋯|reactToMarket|market-list-activity/);
    assert.match(source, board === 'MarketBoard' ? /<MarketListing[\s\S]*?:now="quoteNow"/ : /<MarketListing[\s\S]*?:now="now"/);
    if (board === 'MarketBoard') assert.match(source, /const quoteNow = computed[\s\S]*?now\.value/);
  }
  const listing = componentSource("MarketListing");
  assert.match(listing, /\["time", "时间"\]/);
  assert.match(listing, /:disabled="!canShare" @click="emit\('share'\)"/);
  for (const board of ["MarketBoard", "ConsignmentBoard"]) {
    assert.match(componentSource(board), /@share="shareGroup\(/);
    assert.match(componentSource(board), /copyShare\(shareListingText\(/);
  }
  assert.match(listing, /time: quoteTime\(row.updatedAt, props.now\)/);
  assert.match(listing, /<MarketIdentity[\s\S]*?market-list-time/);
  assert.match(listing, /@click="confirmSale\(row.id\)"/);
  assert.match(componentSource("MarketIdentity"), /copyMarketText\(value,[\s\S]*copyCode\(value\)[\s\S]*@click="copy"/);
  assert.match(listing, /\["action", "互动"\]/);
  assert.match(listing, /<WikiIcon v-else name="trash"/);
  assert.match(listing, /<text v-if="confirming === row.id">确认<\/text>/);
  assert.match(listing, /:aria-label="[^"\n]*确认售罄[^"\n]*标记售罄/);
  assert.match(componentSource("ConsignmentBoard"), /confirming\.value !== listing\.id[\s\S]*@sold-out="soldOut"/);
});

test("家具卡片模板保留材料和来源，去除尺寸", () => {
  const { descriptor, errors } = parse(componentSource("CatalogItemSummary"));
  assert.deepEqual(errors, []);
  assert.match(descriptor.template.content, /mat\.name/);
  assert.match(descriptor.template.content, /获取/);
  assert.doesNotMatch(descriptor.template.content, /尺寸|catalog-size|size\.width|size\.depth/);
  for (const board of ["CatalogPage", "CatalogSets"]) {
    assert.match(componentSource(board), /<CatalogItemSummary\b/);
  }
});
