import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { legacyOrigin, resolveLegacyPath, stage3Routes, splitHref, toLegacyUrl } from "../apps/uni/src/shared/routes.ts";
import { wateringRows } from "../apps/uni/src/shared/gardening.ts";

import { fieldGuides, fieldGroups } from '../src/lib/field-guides.ts';
import { FRIEND_LINKS } from '../src/lib/site.ts';
import { mobileNavigation, navigation } from '../src/lib/navigation.ts';
import { webEntry } from '../apps/uni/src/shared/web-entry.ts';

test('目录工具直达内嵌页，12 个旧专题链接仍可独立往返', () => {
  const tools = {
    uses: ['/gathering/?tool=uses', '/pages/gathering/index?tool=uses'],
    friends: ['/neighbors/', '/pages/neighbors/index'],
    cooking: ['/cooking/?tool=cooking', '/pages/cooking/index?tool=cooking'],
    hair: ['/gardening/flowers/?tool=hair', '/pages/gardening/flowers?tool=hair'],
    homes: ['/guides/decoration/?tool=homes', '/pages/guides/decoration?tool=homes'],
  };
  assert.equal(fieldGuides.length, 12);
  const listed = fieldGroups.flatMap(group => group.guides.map(g => g.slug)).sort();
  assert.equal(listed.length, 8);
  assert.deepEqual(listed, fieldGuides.map(g => g.slug).filter(slug => !['uses', 'friends', 'luca', 'recorder'].includes(slug)).sort());
  for (const { slug, href, entryHref } of fieldGuides) {
    const legacy = `/pages/field/${slug}`;
    assert.equal(href, `/guides/${slug}/`);
    assert.equal(resolveLegacyPath(href), legacy);
    assert.equal(toLegacyUrl(legacy), href);
    const [web, uni] = tools[slug] ?? [href, legacy];
    assert.equal(entryHref, web);
    assert.equal(resolveLegacyPath(web), uni);
    assert.equal(toLegacyUrl(uni), web);
  }
  // 换季清单已下线：旧专题链接不再进入目录与工具映射，仅兼容页直连。
  assert.ok(!fieldGuides.some(({ slug }) => slug === 'season'));
  assert.equal(toLegacyUrl('/pages/field/season'), undefined);
});

const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");
const pathname = file => "/" + file.replace(/(^|\/)index\.html$/, "$1");
const htmlFiles = async path => (await readdir(new URL(path, root), { recursive: true }))
  .map(file => file.replaceAll("\\", "/")).filter(file => file.endsWith(".html")).sort();
const h5Files = await htmlFiles("dist-h5/");
const rendered = "apps/uni/dist/static-astro/";

test('关于紧随其他，独立路由不预载图鉴，静态页保留说明与工具箱入口', async () => {
  for (const menu of [navigation, mobileNavigation]) {
    const other = menu.findIndex(group => group.label === '其他');
    assert.ok(other >= 0);
    assert.deepEqual(menu[other + 1].links, [['关于', '/about/']]);
    assert.equal(menu.flatMap(group => group.links).filter(([, href]) => href === '/about/').length, 1);
  }
  assert.deepEqual(webEntry('/about/'), { module: 'pages-about-about', keys: [] });
  const html = await read('dist-h5/about/index.html');
  const main = html.match(/<main\b[^>]*>[\s\S]*?<\/main>/)?.[0];
  assert.match(main, /关于星布谷星笺[\s\S]*数据来源[\s\S]*星笺工具箱[\s\S]*href="https:\/\/xjtools\.pid\.im\/"/);
  assert.match(html, /rel="modulepreload" href="\/assets\/pages-about-about\./);
});

test('网页并行加载当前页脚本和入口清单，静态图片仅在禁用脚本时出现', async () => {
  for (const path of ['', 'guides/', 'guides/uses/', 'guides/friends/', 'entertainment/', 'appearance/sets/',
    'furniture/', 'creatures/', 'cooking/', 'gardening/cultivation/', 'mutual/', 'neighbors/']) {
    const html = await read(`dist-h5/${path}index.html`);
    const [head, body] = html.split('<body>');
    assert.match(head, /rel="modulepreload" href="\/assets\/pages-/);
    assert.match(head, /as="fetch" href="\/data\/manifest\.json"/, path);
    assert.doesNotMatch(head, /\/data\/(?:v|releases|market)\//, path);
    assert.equal(body.match(/<\/noscript>/gi)?.length, 1, path);
    const footer = body.match(/<footer\b[^>]*>[\s\S]*?<\/footer>/)?.[0];
    assert.ok(footer, path);
    for (const { name, href } of FRIEND_LINKS) {
      assert.ok(footer.includes(`href="${href}"`) && footer.includes(name), path);
    }
    assert.doesNotMatch(body.replace(/<noscript>[\s\S]*?<\/noscript>/, ''), /<img\b/i);
    assert.doesNotMatch(body, /data-(collection-scores|choices)=/);
  }
});

test('市场直达页在组件启动前只预载当前频道，带筛选的商店跳过默认报价', async t => {
  if (process.env.VITE_API_BASE || process.env.VITE_DATA_BASE) return t.skip('独立数据域不启用同源预加载');
  const head = (await read('dist-h5/mutual/index.html')).split('</head>')[0];
  const script = [...head.matchAll(/<script>([\s\S]*?)<\/script>/g)].find(m => m[1].includes('/api/market/'));
  assert.ok(script);
  assert.ok(script.index < head.indexOf('rel="stylesheet"'), '行情预载不能等待样式加载');
  const { runInNewContext } = await import('node:vm');
  for (const [suffix, expected] of [['#crops', 'crops'], ['#shop', 'shop?view=page&page=1'], ['#consignments', 'consignments?view=index&preview=1'], ['?shelf=A#shop', null]]) {
    const links = [];
    runInNewContext(script[1], { location: new URL('https://example.org/mutual/' + suffix), URLSearchParams,
      document: { createElement: () => ({}), head: { appendChild: el => links.push(el.href) } } });
    assert.deepEqual(links, expected ? ['/api/market/' + expected] : []);
  }
});

test("微信页尾与移动 Web 保持相同入口，弹窗保留搜索分组、反馈和关闭操作", async () => {
  const component = name => read(`dist-mp-weixin/components/${name}.wxml`);
  const shell = await component("WikiShell");
  const footer = shell.slice(shell.indexOf("official-bottom-bar"));
  assert.match(footer, /bottom-mascot-brand[\s\S]+bottom-friends[\s\S]+bottom-social-row/);
  assert.doesNotMatch(footer, /footer-links|万象收藏|星海奇季/);
  assert.doesNotMatch(await read("dist-mp-weixin/pages/index/index.wxml"), /home-announcement/);
  const announcement = await component("AnnouncementPanel");
  assert.match(announcement, /<wiki-dialog\b[\s\S]+<wiki-button\b[^>]*bindclick[^>]*>✕[\s\S]+问题反馈与共建[\s\S]+announce-qq-btn/);
  assert.doesNotMatch(announcement, /<native-button/);
  assert.match(await component("SearchBar"), /全站极速搜索[\s\S]+search-group-title[\s\S]+显示更多结果/);
  assert.match(await component("JournalPanel"), /journal-panel-header[\s\S]+<scroll-view/);
  assert.match(await read("dist-mp-weixin/pages/mutual/MarketDialog.wxml"), /<wiki-dialog\b[\s\S]+data-market-close[\s\S]+market-dialog-body/);
  assert.match(await component("WikiDialog"), /wiki-shade[^>]+catchtouchmove[\s\S]+aria-modal="true"[\s\S]+<slot/);
});

test("H5 保留静态渲染生成的全部 HTML 路径", async () => {
  const astroFiles = await htmlFiles(rendered);
  assert.ok(astroFiles.includes("starsea-travel/islands/index.html"));
  assert.deepEqual(h5Files, astroFiles);
  assert.ok(!h5Files.some(file => /^(creatures|neighbors)\/\d+\//.test(file)));
  const { redirectCatalogEntry } = await import('../functions/_lib/catalog-redirect.ts');
  for (const path of ['creatures/41001/', 'neighbors/1005']) {
    const request = new Request('https://test.invalid/' + path + '?q=mail&id=1');
    const res = redirectCatalogEntry({request, next: assert.fail});
    assert.equal(res.status, 301);
    const [kind,id] = path.split('/');
    assert.equal(res.headers.get('location'), 'https://test.invalid/' + kind + '/?q=mail&id=' + id);
  }
});

test("代表页继承 Astro 元信息，保留正文和 H5 入口资源", async () => {
  const samples = [
    ["index.html", "其他"], ["creatures/index.html", "三色锦鲤"],
    ["cooking/index.html", "和煦花果茶"], ["neighbors/index.html", "幻雪"],
    ["furniture/sets/3/index.html", "麦田拾穗"], ["appearance/sets/401/index.html", "越桃花开"],
    ["guides/decoration/index.html", "小栖地"],
    ["starsea-travel/index.html", "沐雪季·禾夏H84"], ["starsea-travel/islands/index.html", "丰饶宝箱"],
    ["gardening/cultivation/index.html", "杂交路线"],
    ["mutual/index.html", "物品寄售"], ["titles/index.html", "称号"], ["404.html", "手账"],
  ];
  const tags = /<title>[\s\S]*?<\/title>|<meta (?:name="description"|property="og:[^"]+")[^>]*>|<link rel="canonical"[^>]*>/g;
  for (const [file, content] of samples) {
    const [astro, html] = await Promise.all([read(rendered + file), read("dist-h5/" + file)]);
    const head = value => value.match(/<head>[\s\S]*?<\/head>/)[0];
    assert.deepEqual(head(html).match(tags), head(astro).match(tags), file);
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
    assert.equal(html, await read(rendered + file));
  }
});

test("旧烹饪页只保留 Web 永久跳转，不生成独立页面", async () => {
  assert.ok(!h5Files.includes("guides/cooking-value/index.html"));
  const redirects = (await read("dist-h5/_redirects")).split(/\r?\n/).map(line => line.trim().split(/\s+/));
  for (const url of ["/guides/cooking-value", "/guides/cooking-value/"]) {
    assert.deepEqual(redirects.find(([from]) => from === url), [url, "/cooking/", "301"]);
  }
  const app = JSON.parse(await read("dist-mp-weixin/app.json"));
  const pages = [...app.pages, ...(app.subPackages ?? app.subpackages).flatMap(({ root, pages }) => pages.map(path => `${root}/${path}`))];
  assert.ok(pages.includes("pages/cooking/index"));
  assert.ok(!pages.includes("pages/guides/cooking-value"));
});

test("菜肴图鉴内置收益排序，H5 和微信保留杂交路线筛选栏入口且没有尾部箭头", async () => {
  const [cooking, flowers, miniCooking, miniFlowers] = await Promise.all([
    "dist-h5/cooking/index.html", "dist-h5/gardening/flowers/index.html",
    "dist-mp-weixin/pages/cooking/index.wxml", "dist-mp-weixin/pages/gardening/flowers.wxml",
  ].map(read));
  assert.match(flowers, /<a class="filter-quick-link guide-quick-link" href="\/gardening\/cultivation\/#flower-routes"[^>]*>杂交路线<\/a>/);
  assert.doesNotMatch(cooking + miniCooking, /材料来源速查|cooking-staples|菜价计算|烹饪菜肴|(?:href|url)="\/(?:pages\/)?guides\/cooking-value/);
  assert.match(cooking, /id="other-food-stamina"/);
  const sortButtons = cooking.match(/<[^>]+\bdata-field="[^"]+"[^>]*>/g) ?? [];
  for (const field of ["price", "profit", "value"]) {
    const button = sortButtons.find(tag => tag.includes('data-field="' + field + '"'));
    assert.ok(button, field);
    assert.match(button, /data-dir="desc"/);
    assert.match(button, /data-toggleable="true"/);
  }
  const filters = await read("dist-mp-weixin/components/CatalogFilters.wxml");
  assert.match(filters, /<view class="[^"]*filter-search-row[^"]*"><search-field[^>]*\/><view wx:if="[^"]+" class="[^"]*filter-quick-tools[^"]*"><slot name="tools"\/>/);
  const tools = miniFlowers.match(/<catalog-filters\b[^>]*>([\s\S]*?)<\/catalog-filters>/)?.[1] ?? "";
  const slots = [...tools.matchAll(/<view\b[^>]*\bslot="tools"[^>]*>([\s\S]*?)<\/view>/g)];
  assert.equal(slots.length, 1);
  const links = [...slots[0][1].matchAll(/<wiki-link\b[^>]*\sclass="([^"]+)"[^>]*>([^<]*)<\/wiki-link>/g)];
  assert.deepEqual(links.map(link => link[2]), ['杂交路线']);
  assert.match(links[0][1], /^filter-quick-link guide-quick-link(?: |$)/);
  assert.match(slots[0][1], /<wiki-button\b(?=[^>]*\bclass="filter-quick-link(?: [^"]*)?")(?=[^>]*\bbind:?click=)[^>]*>染发花材\s*\{\{[^}]+\}\}<\/wiki-button>/);
  assert.match(miniFlowers, /<guide-tools\b/);
  const script = await read('dist-mp-weixin/pages/gardening/flowers.js');
  assert.ok(script.includes('/gardening/cultivation/#flower-routes'));
  assert.ok(!script.includes('/guides/hair/'));
  const flowersSource = await read('apps/uni/src/pages/gardening/flowers.vue');
  assert.match(flowersSource, /<WikiButton\b[^>]*:aria-expanded="!!toolOpen"[^>]*@click="toolOpen = !toolOpen"[^>]*>染发花材/);
  assert.match(flowersSource, /<view v-if="toolOpen !== undefined" v-show="toolOpen">\s*<GuideTools kind="hair" embedded/);
  assert.match(flowersSource, /if \(tool === "hair"\) toolOpen\.value = true/);
});

test("礼包图鉴只提供搜索，奖池及收集标记仅在单个详情弹窗内展示", async () => {
  const html = await read("dist-h5/gift-boxes/index.html");
  assert.match(html, /搜索礼包、编号或物品名称/);
  assert.doesNotMatch(html, /class="filter-(?:quick-tools|group-row|sort-row|reset-btn)/);
  assert.match(html, /data-reward-id=/);
  const mini = await read("dist-mp-weixin/components/SupplementalCatalog.wxml");
  assert.match(mini, /catalog-reward-toggle/);
  assert.equal(mini.match(/<wiki-dialog\b/g)?.length, 1);
  const [list, dialog] = mini.split('<wiki-dialog');
  assert.doesNotMatch(list, /reward-choice/);
  assert.match(dialog, /reward-choice/);
  assert.match(mini, /reward-selected/);
});

test('娱乐用具静态页完整呈现分类、标记筛选、正式名称与礼包来源', async () => {
  const entries = JSON.parse(await read('public/data/entertainment.json'));
  assert.equal(new Set(entries.map(row => row.category)).size, 9);
  for (const base of [rendered, 'dist-h5/']) {
    const html = await read(base + 'entertainment/index.html');
    const head = html.match(/<head>[\s\S]*?<\/head>/)[0];
    const canonical = head.match(/<link rel="canonical" href="([^"]+)"/)[1];
    assert.equal(new URL(canonical).pathname, '/entertainment/');
    assert.match(head, /<title>[^<]*娱乐用具/);
    assert.match(head, /name="description" content="[^"]*娱乐用具/);
    assert.doesNotMatch(head, /noindex/);
    assert.ok((await read(base + 'sitemap-0.xml')).includes(`<loc>${canonical}</loc>`));
    const main = html.match(/<main\b[\s\S]*?<\/main>/)[0];
    assert.match(main, /data-dim="category"/);
    assert.match(main, /data-dim="collect"/);
    assert.match(main, />已标记</);
    assert.doesNotMatch(main, /优美波比/);
    const cards = [...main.matchAll(/<article\b[^>]*\bid="catalog-(\d+)"[\s\S]*?<\/article>/g)];
    assert.equal(cards.length, entries.length);
    const byId = new Map(cards.map(([html, id]) => [Number(id), html]));
    for (const { id, name, category, relatedHref } of entries) {
      const card = byId.get(id);
      assert.ok(card?.includes(name) && card.includes(`data-category="${category}"`), name);
      if (relatedHref) assert.ok(card.includes(`href="${relatedHref}"`), name);
    }
    assert.ok(byId.get(90053).includes('href="/gift-boxes/#catalog-22017"'));
  }
});

const catalogAliases = [
  ['/guides/uses/', '/gathering/', '?tool=uses', 'item-uses'],
  ['/guides/friends/', '/neighbors/', '', 'neighbor-list'],
];

test('旧用途与来信页保留参数跳转，静态正文直达对应图鉴或档案，规范地址不含查询参数', async () => {
  for (const [alias, catalog, query, anchor] of catalogAliases) {
    for (const base of [rendered, 'dist-h5/']) {
      const [oldPage, target] = await Promise.all([alias, catalog].map(path => read(base + path.slice(1) + 'index.html')));
      const head = oldPage.match(/<head>[\s\S]*?<\/head>/)[0];
      const canonical = /<link rel="canonical" href="([^"]+)"/;
      const url = target.match(canonical)[1];
      assert.equal(new URL(url).href, new URL(catalog, url).href, catalog);
      assert.equal(head.match(canonical)[1], url, alias);
      assert.match(head, /name="robots" content="noindex"/);
      assert.doesNotMatch(head, /http-equiv="refresh"/i);
      const main = oldPage.match(/<main\b[\s\S]*?<\/main>/)[0];
      assert.ok(main.includes(`href="${catalog}${query}#${anchor}"`), alias);
      assert.ok(target.includes(`id="${anchor}"`), catalog);
    }
  }
});

test('禁用脚本的来信入口与本人折叠信件在列表内对应', async () => {
  const { residents } = JSON.parse(await read('public/data/field/friends.json'));
  const index = await read('dist-h5/neighbors/index.html');
  const links = [...index.matchAll(/href="#letters-(\d+)"/g)].map(m => Number(m[1]));
  assert.deepEqual(links.sort(), residents.map(r => r.npcId).sort());
  assert.doesNotMatch(index, /id="letters-1014"/);
  for (const { npcId, letters } of residents) {
    const section = index.match(new RegExp('<section\\b[^>]*id="letters-' + npcId + '"[^>]*>[\\s\\S]*?</section>'))?.[0];
    assert.ok(section, String(npcId));
    assert.equal(section.match(/<details\b/g)?.length, new Set(letters.map(l => JSON.stringify([l.title, l.body]))).size);
    assert.doesNotMatch(section, /<details[^>]*\bopen\b/);
  }
});

test('所有可索引页面的标题、摘要、分享信息、结构化数据和更新时间一致', async () => {
  const sitemap = await read('dist-h5/sitemap-0.xml');
  const titles = new Set();
  const descriptions = new Set();
  const urls = [...sitemap.matchAll(/<url><loc>([^<]+)<\/loc>(.*?)<\/url>/g)];
  assert.ok(urls.length > 0);
  for (const [, url, metadata] of urls) {
    const path = new URL(url).pathname;
    assert.match(metadata, /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/, path);
    const html = await read(`dist-h5${path}index.html`);
    const head = html.split('</head>')[0];
    const title = head.match(/<title>([^<]+)<\/title>/)?.[1];
    const description = head.match(/name="description" content="([^"]+)"/)?.[1];
    assert.match(title, /^星布谷地.+｜星布谷星笺$/, path);
    assert.match(description, /星布谷地/, path);
    assert.ok(!titles.has(title) && !descriptions.has(description), path);
    titles.add(title);
    descriptions.add(description);
    assert.ok(head.includes(`property="og:title" content="${title}"`), path);
    assert.ok(head.includes(`property="og:description" content="${description}"`), path);
    assert.ok(head.includes(`rel="canonical" href="${url}"`), path);
    assert.match(head, /name="twitter:card" content="summary"/, path);
    const image = new URL(head.match(/property="og:image" content="([^"]+)"/)[1]);
    await access('dist-h5' + image.pathname);
    const schema = JSON.parse(head.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1] ?? '[]');
    const page = schema.find(item => item.url === url);
    assert.ok(page, path);
    if (path === '/') assert.equal(page['@type'], 'WebSite');
    else assert.equal(schema.find(item => item['@type'] === 'BreadcrumbList')?.itemListElement.at(-1).item, url);
    if (/^\/(creatures|shop|appearance|furniture)\/(page\/\d+\/)?$/.test(path)) {
      const items = page.mainEntity.itemListElement;
      const cards = html.split(/<div\b[^>]*\bdata-catalog-cards\b[^>]*>/)[1] ?? '';
      assert.equal(items.length, (cards.match(/<article\b/g) ?? []).length, path);
      assert.ok(items.length && description.includes(items[0].name), path);
      assert.match(cards, /<img [^>]*alt="[^"]+"/, path);
    }
  }
});

test("H5 站点地图继承 Astro 并排除 noindex 和规范地址别名", async () => {
  for (const file of ["sitemap-index.xml", "robots.txt", "_headers"]) {
    assert.equal(await read("dist-h5/" + file), await read(rendered + file));
  }
  const urls = value => [...value.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  const omitted = ["/creatures/page/all/", "/shop/page/all/", "/furniture/page/all/", "/appearance/page/all/",
    ...catalogAliases.map(([alias]) => alias), "/guides/cooking-value/", "/creatures/weather/", "/gardening/flowers/crossbreeding/", "/mutual/crops/", "/mutual/shop/", "/gathering/all/", "/404.html"];
  const expected = urls(await read(rendered + "sitemap-0.xml")).filter(url => !omitted.includes(new URL(url).pathname));
  assert.deepEqual(urls(await read("dist-h5/sitemap-0.xml")), expected);
  for (const path of omitted.filter(path => path.includes("/page/"))) {
    assert.match(await read("dist-h5" + path + "index.html"), /name="robots" content="noindex"/);
  }
});

test("每个阶段 3 地址能进入已注册的 UniApp 页面并映射回旧网站", async () => {
  const config = JSON.parse((await read("apps/uni/src/pages.json")).replace(/^\uFEFF/, ""));
  const pages = [...config.pages, ...config.subPackages.flatMap(({ root, pages }) => pages.map(({ path }) => ({ path: `${root}/${path}` })))];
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
