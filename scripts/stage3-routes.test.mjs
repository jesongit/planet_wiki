import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { legacyOrigin, resolveLegacyPath, stage3Routes, splitHref, toLegacyUrl } from "../apps/uni/src/shared/routes.ts";
import { wateringRows } from "../apps/uni/src/shared/gardening.ts";

const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");
const pathname = file => "/" + file.replace(/(^|\/)index\.html$/, "$1");
const htmlFiles = async path => (await readdir(new URL(path, root), { recursive: true }))
  .map(file => file.replaceAll("\\", "/")).filter(file => file.endsWith(".html")).sort();
const h5Files = await htmlFiles("dist-h5/");

test("H5 与 Astro 的全部 HTML 路径逐条相同", async () => {
  const astroFiles = await htmlFiles("dist/");
  assert.ok(astroFiles.includes("starsea-travel/islands/index.html"));
  assert.deepEqual(h5Files, astroFiles);
});

test("代表页继承 Astro 元信息，保留正文和 H5 入口资源", async () => {
  const samples = [
    ["index.html", "兑换码"], ["creatures/41001/index.html", "三色锦鲤"],
    ["cooking/index.html", "和煦花果茶"], ["neighbors/1005/index.html", "幻雪"],
    ["furniture/sets/3/index.html", "麦田拾穗"], ["appearance/sets/401/index.html", "越桃花开"],
    ["guides/cooking-value/index.html", "熟练度"], ["guides/decoration/index.html", "小栖地"],
    ["starsea-travel/index.html", "沐雪季·禾夏H84"], ["starsea-travel/islands/index.html", "丰饶宝箱"],
    ["gardening/cultivation/index.html", "杂交路线"],
    ["mutual/index.html", "物品寄售"], ["titles/index.html", "称号"], ["404.html", "手账"],
  ];
  const tags = /<title>[\s\S]*?<\/title>|<meta (?:name="description"|property="og:[^"]+")[^>]*>|<link rel="canonical"[^>]*>/g;
  for (const [file, content] of samples) {
    const [astro, html] = await Promise.all([read("dist/" + file), read("dist-h5/" + file)]);
    const head = value => value.match(/<head>[\s\S]*?<\/head>/)[0];
    const expectedHead = file === "guides/cooking-value/index.html" ? head(astro).replaceAll("菜价计算", "烹饪菜肴") : head(astro);
    assert.deepEqual(head(html).match(tags), expectedHead.match(tags), file);
    assert.ok(head(html).match(/<script[^>]*src="\/assets\/[^"]+\.js"/), file);
    assert.ok(head(html).match(/<link[^>]*href="\/assets\/[^"]+\.css"/), file);
    const main = html.match(/<main\b[\s\S]*?<\/main>/)[0];
    assert.ok(main.includes(content), file);
    assert.doesNotMatch(main, /<script\b/, file);
  }
  for (const path of ["creatures/weather", "gardening/flowers/crossbreeding", "mutual/crops", "mutual/shop"]) {
    const file = path + "/index.html";
    const html = await read("dist-h5/" + file);
    assert.match(html, /name="robots" content="noindex"/);
    assert.match(html, /http-equiv="refresh"/);
    assert.equal(html, await read("dist/" + file));
  }
});

test("H5 和微信小程序的烹饪和杂交入口共用筛选栏样式且没有尾部箭头", async () => {
  const [cooking, flowers, guide, miniCooking, miniFlowers, miniGuide] = await Promise.all([
    "dist-h5/cooking/index.html", "dist-h5/gardening/flowers/index.html", "dist-h5/guides/cooking-value/index.html",
    "dist-mp-weixin/pages/cooking/index.wxml", "dist-mp-weixin/pages/gardening/flowers.wxml", "dist-mp-weixin/pages/guides/cooking-value.json",
  ].map(read));
  assert.match(cooking, /<a class="filter-quick-link guide-quick-link" href="\/guides\/cooking-value\/"[^>]*>烹饪菜肴<\/a>/);
  assert.match(flowers, /<a class="filter-quick-link guide-quick-link" href="\/gardening\/cultivation\/#flower-routes"[^>]*>杂交路线<\/a>/);
  assert.doesNotMatch(cooking + miniCooking, /材料来源速查|cooking-staples|菜价计算/);
  assert.match(cooking, /id="other-food-stamina"/);
  assert.match(guide, /<h1\b[^>]*>烹饪菜肴<\/h1>/);
  assert.doesNotMatch(guide, /菜价计算/);
  for (const [template, label] of [[miniCooking, "烹饪菜肴"], [miniFlowers, "杂交路线"]]) {
    const link = new RegExp(`<view class="filter-search-row"><search-field[^>]*\\/><wiki-link\\b[^>]*\\bclass="filter-quick-link guide-quick-link"[^>]*>${label}<\\/wiki-link>`);
    assert.match(template, link);
  }
  assert.equal(JSON.parse(miniGuide).navigationBarTitleText, "烹饪菜肴");
});

test("H5 站点地图继承 Astro 并排除 noindex 和规范地址别名", async () => {
  for (const file of ["sitemap-index.xml", "robots.txt", "_headers"]) {
    assert.equal(await read("dist-h5/" + file), await read("dist/" + file));
  }
  const urls = value => [...value.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  const omitted = ["/creatures/page/all/", "/shop/page/all/", "/furniture/page/all/", "/appearance/page/all/",
    "/creatures/weather/", "/gardening/flowers/crossbreeding/", "/mutual/crops/", "/mutual/shop/", "/gathering/all/", "/404.html"];
  const expected = urls(await read("dist/sitemap-0.xml")).filter(url => !omitted.includes(new URL(url).pathname));
  assert.deepEqual(urls(await read("dist-h5/sitemap-0.xml")), expected);
  for (const path of omitted.filter(path => path.includes("/page/"))) {
    assert.match(await read("dist-h5" + path + "index.html"), /name="robots" content="noindex"/);
  }
});

test("每个阶段 3 地址能进入已注册的 UniApp 页面并映射回旧网站", async () => {
  const { pages } = JSON.parse((await read("apps/uni/src/pages.json")).replace(/^\uFEFF/, ""));
  const registered = new Set(pages.map(({ path }) => "/" + path));
  assert.ok(stage3Routes.every(route => registered.has(route.uni)));
  for (const file of h5Files) {
    const web = pathname(file);
    const query = "?q=%E8%8A%B1+test&tag=a&tag=b#entry";
    const uni = resolveLegacyPath(web + query);
    assert.ok(uni && registered.has(splitHref(uni).path), web);
    assert.equal(toLegacyUrl(uni), (web === "/creatures/weather/" ? "/creatures/" : web) + query, web);
  }

  assert.equal(resolveLegacyPath("/creatures/weather/"), "/pages/creatures/index");
  assert.equal(resolveLegacyPath("/gathering/all/"), "/pages/gathering/index?view=all");
  assert.equal(resolveLegacyPath("/gathering/?view=all"), "/pages/gathering/index?view=all");
  assert.equal(toLegacyUrl("/pages/gathering/index?view=all"), "/gathering/all/");
});

test("阶段 3B 页面使用的版本数据保留条目、档位及关联", async () => {
  const { basePath, files } = JSON.parse(await read("dist-h5/data/manifest.json"));
  const dataset = async key => JSON.parse(await read(`dist-h5${basePath}/${files[key]}`));
  const [garden, achievements, world, shop, creatures] = await Promise.all(
    ["gardening", "achievements", "world", "shop", "creatures"].map(dataset),
  );
  assert.equal(garden.crops.length, 17);
  assert.equal(garden.crops.flatMap(crop => crop.variants).length, 153);
  assert.ok(garden.crops.every(crop => crop.codexGrowth.maturityDays && crop.codexGrowth.harvestRounds));
  assert.equal(garden.chains.length, 64);
  assert.equal(garden.flowers.length, 95);
  assert.equal(garden.gathering.length, 245);
  assert.equal(garden.fertilizers.length, 3);
  assert.equal(wateringRows(garden.watering).length, 6);
  assert.equal(garden.tips.length, 12);
  assert.equal(achievements.length, 79);
  assert.ok(achievements.every(record => record.tiers.length && record.tiers.every(tier => tier.target !== undefined)));
  assert.equal(world.season.chapters.length, 6);
  assert.equal(world.season.volumes.length, 2);
  assert.ok(world.season.chapters.every(chapter => chapter.questTitles.some(task => task.title)));
  assert.equal(world.islands.length, 85);
  assert.equal(world.activities.length, 17);
  assert.equal(world.tvShopping.length, 7);
  const creaturesById = new Map(creatures.map(({ id, name }) => [id, name]));
  assert.ok(world.islands.flatMap(island => island.creatures).every(ref => ref.name && creaturesById.get(ref.creatureId) === ref.name));
  assert.equal(shop.shelves.length, 5);
  assert.equal(shop.groups.length, 71);
  const offers = shop.products.flatMap(product => product.offers);
  assert.deepEqual(new Set(offers.map(offer => offer.groupId)), new Set(shop.groups.map(group => group.id)));
  assert.ok(offers.every(offer => Number.isFinite(offer.price) && typeof offer.daily === "boolean"));
  assert.ok(offers.some(offer => offer.conditions.length > 0));
});
