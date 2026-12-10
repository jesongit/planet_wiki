import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { legacyLink, legacyOrigin, reservedRoutes, resolveLegacyPath, stage3Routes, splitHref, toLegacyUrl } from "../apps/uni/src/shared/routes.ts";
import { wateringRows } from "../apps/uni/src/shared/gardening.ts";

const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");
const pathname = file => "/" + file.replace(/(^|\/)index\.html$/, "$1");
const htmlFiles = async path => (await readdir(new URL(path, root), { recursive: true }))
  .map(file => file.replaceAll("\\", "/")).filter(file => file.endsWith(".html")).sort();
const h5Files = await htmlFiles("dist-h5/");

test("H5 与 Astro 的 658 个 HTML 路径逐条相同", async () => {
  const astroFiles = await htmlFiles("dist/");
  assert.equal(astroFiles.length, 658);
  assert.equal(h5Files.length, 658);
  assert.deepEqual(h5Files, astroFiles);
});

test("代表页具备准确的元信息、H5 资源及可独立阅读的正文", async () => {
  const samples = [
    ["index.html", "星布谷星笺", "兑换码"],
    ["creatures/41001/index.html", "三色锦鲤捕捉攻略", "三色锦鲤"],
    ["creatures/weather/index.html", "天气限定生物", "可用“天气”筛选查看", "/creatures/", true],
    ["cooking/2110024/index.html", "和煦花果茶菜谱 · 常规菜谱", "和煦花果茶"],
    ["neighbors/1005/index.html", "幻雪友邻档案", "幻雪"],
    ["furniture/page/all/index.html", "家具图鉴", "家具图鉴", "/furniture/page/all/", true],
    ["furniture/sets/3/index.html", "麦田拾穗 · 家具套组", "麦田拾穗"],
    ["appearance/page/all/index.html", "外观图鉴", "外观图鉴", "/appearance/page/all/", true],
    ["appearance/sets/401/index.html", "越桃花开 · 服装套组", "越桃花开"],
    ["gardening/index.html", "采集与种植", "浇水档位"],
    ["gardening/flowers/crossbreeding/index.html", "花卉杂交路线", "培育指引"],
    ["gathering/all/index.html", "野外采集大全", "果树树枝", "/gathering/"],
    ["achievements/index.html", "成就", "钓鱼的大师"],
    ["world/index.html", "星海奇季", "路过星球的季节"],
    ["shop/index.html", "格连商店", "解锁与售卖条件"],
    ["mutual/crops/index.html", "今日菜价", "菜价榜单"],
    ["mutual/shop/index.html", "格连商店", "在售榜单"],
    ["404.html", "404 · 手账缺页", "这页手账被星风吹走啦", "/404.html", true],
  ];
  for (const [file, title, content, canonical = pathname(file), noindex = false] of samples) {
    const html = await read("dist-h5/" + file);
    const head = html.match(/<head>([\s\S]*?)<\/head>/)?.[1] ?? "";
    const body = html.match(/<div id="app">([\s\S]*?)<\/body>/)?.[1] ?? "";
    const fullTitle = file === "index.html" ? title : title + " · 星布谷星笺";
    assert.ok(head.includes(`<title>${fullTitle}</title>`), file);
    assert.match(head, /<meta name="description" content="[^"]+">/, file);
    assert.ok(head.includes(`<link rel="canonical" href="${legacyOrigin + canonical}">`), file);
    assert.ok(head.includes(`<meta property="og:title" content="${fullTitle}">`), file);
    assert.ok(head.includes(`<meta property="og:url" content="${legacyOrigin + canonical}">`), file);
    assert.match(head, /<meta property="og:description" content="[^"]+">/, file);
    assert.match(head, /<meta property="og:image" content="https:\/\/[^"]+">/, file);
    assert.equal(/<meta name="robots" content="noindex">/.test(head), noindex, file);
    const resources = [...head.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map(match => match[1]);
    assert.ok(resources.some(url => url.endsWith(".js")) && resources.some(url => url.endsWith(".css")), file);
    await Promise.all(resources.map(url => read("dist-h5" + url)));
    assert.match(body, /<main\b[\s\S]*?<h1\b/, file);
    const main = body.match(/<main\b[\s\S]*?<\/main>/)[0];
    assert.ok(main.includes(content), file);
    assert.match(body, /<a\b[^>]*href="\/(?!\/)[^"]*"/, file);
    assert.doesNotMatch(body, /<script\b/, file);
    if (file === "creatures/weather/index.html") {
      assert.match(head, /<meta http-equiv="refresh" content="0; url=\/creatures\/">/);
      assert.match(main, /<a href="\/creatures\/">动物图鉴<\/a>/);
    }
  }
});

test("站点地图收录所有可索引的规范地址，附带现有爬虫及头部配置", async () => {
  const [index, sitemap] = await Promise.all([read("dist-h5/sitemap-index.xml"), read("dist-h5/sitemap-0.xml")]);
  const declaration = '<' + '?xml version="1.0" encoding="UTF-8"?>';
  const namespace = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';
  assert.equal(index.trim(), `${declaration}\n<sitemapindex ${namespace}><sitemap><loc>${legacyOrigin}/sitemap-0.xml</loc></sitemap></sitemapindex>`);
  assert.ok(sitemap.startsWith(`${declaration}\n<urlset ${namespace}>\n`));
  assert.match(sitemap, /<\/urlset>\s*$/);
  const entries = sitemap.slice(sitemap.indexOf("<urlset"), sitemap.indexOf("</urlset>")).split("\n").slice(1, -1);
  assert.ok(entries.every(entry => /^  <url><loc>https:\/\/[^<]+<\/loc><\/url>$/.test(entry)));
  const urls = entries.map(entry => entry.match(/<loc>([^<]+)<\/loc>/)[1]);
  const omitted = ["/furniture/page/all/", "/appearance/page/all/", "/gathering/all/", "/creatures/weather/", "/404.html"];
  assert.deepEqual(urls, h5Files.map(pathname).filter(path => !omitted.includes(path)).map(path => legacyOrigin + path).sort());
  for (const file of ["robots.txt", "_headers"]) assert.equal(await read("dist-h5/" + file), await read("public/" + file));
});

test("每个阶段 3 地址能进入已注册的 UniApp 页面并映射回旧网站", async () => {
  const { pages } = JSON.parse((await read("apps/uni/src/pages.json")).replace(/^\uFEFF/, ""));
  const registered = new Set(pages.map(({ path }) => "/" + path));
  assert.ok(stage3Routes.every(route => registered.has(route.uni)));
  assert.deepEqual(reservedRoutes.map(route => route.web), ["/mutual/"]);
  for (const file of h5Files) {
    const web = pathname(file);
    const query = "?q=%E8%8A%B1+test&tag=a&tag=b#entry";
    const uni = resolveLegacyPath(web + query);
    assert.ok(uni && registered.has(splitHref(uni).path), web);
    assert.equal(legacyLink(web), web);
    assert.equal(toLegacyUrl(uni), (web === "/creatures/weather/" ? "/creatures/" : web) + query, web);
  }

  assert.equal(resolveLegacyPath("/creatures/weather/"), "/pages/creatures/index");
  assert.equal(resolveLegacyPath("/gathering/all/"), "/pages/gathering/index?view=all");
  assert.equal(resolveLegacyPath("/gathering/?view=all"), "/pages/gathering/index?view=all");
  assert.equal(toLegacyUrl("/pages/gathering/index?view=all"), "/gathering/all/");
  assert.equal(legacyLink("/mutual/shop/"), "/mutual/shop/");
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
  assert.equal(shop.groups.length, 52);
  const offers = shop.products.flatMap(product => product.offers);
  assert.deepEqual(new Set(offers.map(offer => offer.groupId)), new Set(shop.groups.map(group => group.id)));
  assert.ok(offers.every(offer => Number.isFinite(offer.price) && typeof offer.daily === "boolean"));
  assert.ok(offers.some(offer => offer.conditions.length > 0));
});
