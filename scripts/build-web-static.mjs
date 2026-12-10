import { existsSync } from "node:fs";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { flowerGrowingGuide, flowerName, gardeningLinks, plainPlantText, wateringRows } from "../apps/uni/src/shared/gardening.ts";
import { legacyLink, legacyOrigin } from "../apps/uni/src/shared/routes.ts";
import { shopConditionText } from "../apps/uni/src/shared/shop.ts";
import { SITE_NAME } from "../src/lib/site.ts";
import { buildWikiData } from "./build-wiki-data.mjs";
import { outputFiles, rewritePngOutput, sourceOnlyFiles } from "./pages-assets.mjs";
import { verifyH5 } from "./verify-pages-output.mjs";

export { readCreatures } from "./build-wiki-data.mjs";

const root = new URL("../", import.meta.url);
const publicDir = fileURLToPath(new URL("public/", root));
const output = fileURLToPath(new URL("dist-h5/", root));
const viteOutput = fileURLToPath(new URL("apps/uni/dist/h5/", root));
const astroOutput = fileURLToPath(new URL("apps/uni/dist/static-astro/", root));
const site = legacyOrigin;

const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escape = value => String(value).replace(/[&<>"']/g, char => entities[char]);
const scripts = /<script\b[^>]*>[\s\S]*?<\/script>/gi;
const styles = /<link\b[^>]*\brel=["'](?:stylesheet|modulepreload)["'][^>]*>/gi;
const navigation = [
  ["首页", "/"], ["动物", "/creatures/"], ["烹饪", "/cooking/"], ["友邻", "/neighbors/"],
  ["家具", "/furniture/"], ["外观", "/appearance/"], ["种植总览", "/gardening/"], ["采集", "/gathering/"],
  ["成就", "/achievements/"], ["星海奇季", "/world/"], ["格连商店图鉴", "/shop/"],
  ["今日菜价", "/mutual/crops/"], ["格连商店互助", "/mutual/shop/"],
];

const marketBodies = {
  "/mutual/crops/": `<main class="app-main"><h1>今日菜价</h1>
    <p>浏览和发布本时段的作物收购价。菜价每天 12:00 和 20:00 换期。</p>
    <section><h2>菜价榜单</h2><p>开启 JavaScript 后可查看报价、按作物筛选并发布菜价。</p></section>
    <p><a href="/gardening/crops/">查看作物图鉴</a> · <a href="/mutual/shop/">格连商店互助</a></p></main>`,
  "/mutual/shop/": `<main class="app-main"><h1>格连商店互助</h1>
    <p>查找其他玩家分享的在售商品。商品榜单每天 06:00 换期。</p>
    <section><h2>在售榜单</h2><p>开启 JavaScript 后可按商品名或货架查找，也可以发布今天的在售商品。</p></section>
    <p><a href="/shop/">查看格连商店图鉴</a> · <a href="/mutual/crops/">今日菜价</a></p></main>`,
};

function gardeningBody(garden) {
  return `
    <section class="portal-grid portal-grid-compact">
      ${gardeningLinks.map(({ href, title, description }) =>
        `<a class="portal-card" href="${href}"><h2>${title}</h2><p>${description}</p></a>`).join("")}
    </section>
    <p><a href="/gathering/all/">野外采集大全</a></p>
    <section class="detail-sheet"><h2>肥料</h2><dl>${garden.fertilizers.map(({ name, desc }) =>
      `<dt><strong>${escape(name)}</strong></dt><dd>${escape(plainPlantText(desc))}</dd>`).join("")}</dl></section>
    <section class="detail-sheet"><h2>浇水档位</h2><p>数值来自游戏配置，${escape(garden.watering.note)}。</p>
      <table><thead><tr><th scope="col">配置值</th><th scope="col">访客</th><th scope="col">友邻</th></tr></thead>
      <tbody>${wateringRows(garden.watering).map(({ value, visitorTier, neighborTier }) =>
        `<tr><th scope="row">${value}</th><td>${visitorTier || "—"}</td><td>${neighborTier || "—"}</td></tr>`).join("")}</tbody></table>
    </section>
    <section class="detail-sheet"><h2>种植提示</h2><ul>${garden.tips.map(({ topic, text }) =>
      `<li><strong>${escape(topic)}</strong> ${escape(plainPlantText(text))}</li>`).join("")}</ul></section>`;
}

function crossbreedingBody(garden) {
  const flowers = new Map(garden.flowers.map(flower => [flower.plantId, flowerName(flower)]));
  return `<section class="detail-sheet"><h2>培育指引</h2>
    <ol>${flowerGrowingGuide.map(tip => `<li>${escape(tip)}</li>`).join("")}</ol>
    <details><summary>查看全部杂交配方表</summary>
      <table><thead><tr><th scope="col">品种</th><th scope="col">亲本一</th><th scope="col">亲本二</th><th scope="col">培育结果</th></tr></thead>
      <tbody>${garden.flowerRecipes.flatMap(({ species, recipes }) => recipes.map(({ parentA, parentB, result }) =>
        `<tr><th scope="row">${escape(species)}</th>${[parentA, parentB, result].map(id => `<td>${escape(flowers.get(id))}</td>`).join("")}</tr>`
      )).join("")}</tbody></table>
    </details></section>`;
}

function shopBody(shop) {
  const offersByGroup = new Map(shop.groups.map(({ id }) => [id, []]));
  for (const product of shop.products) {
    for (const offer of product.offers) offersByGroup.get(offer.groupId).push({ product, offer });
  }
  return `<section class="detail-sheet"><h2>货架分组与售卖条件</h2>
    <p>查看各分组的参考价、刷新方式及解锁与售卖条件。</p>
    <p><a href="${legacyLink("/mutual/shop/")}">前往互助商店</a></p>
    ${shop.shelves.map(shelf => `<details><summary>${escape(shelf.title)}</summary>
      ${shop.groups.filter(group => group.shelfId === shelf.id).map(group => `
        <details><summary>分组 ${group.id}</summary>
          <p>${group.pages.map(({ id, daily }) => `售卖页 ${id} · ${daily ? "每日刷新" : "固定售卖"}`).join("、")}</p>
          <ul>${offersByGroup.get(group.id).map(({ product, offer }) =>
            `<li><a href="#${product.rowIds[0]}">${escape(product.name)}</a> · ${offer.price} 碎钱${offer.conditions.length
              ? `<ul>${offer.conditions.map(condition => `<li>${escape(shopConditionText(condition))}</li>`).join("")}</ul>` : ""}</li>`
          ).join("")}</ul>
        </details>`).join("")}
    </details>`).join("")}
  </section>`;
}

function weatherPage(html) {
  const title = `天气限定生物 · ${SITE_NAME}`;
  const description = "天气限定生物已并入动物图鉴。可按天气筛选查看。";
  const canonical = site + "/creatures/";
  return {
    canonical, noindex: true, fallbackStyles: "",
    metadata: `<title>${title}</title>
  <meta name="description" content="${description}">
  <link rel="canonical" href="${canonical}">
  <meta name="robots" content="noindex">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:url" content="${canonical}">
  <meta property="og:site_name" content="${SITE_NAME}">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="zh_CN">
  <meta property="og:image" content="${site}/assets/official/brand-wordmark-v3.png.webp">
  ${html.match(/<meta http-equiv="refresh"[^>]*>/)[0]}`,
    main: `<main class="app-main"><h1>天气限定生物</h1>${html.match(/<p>[\s\S]*?<\/p>/)[0]}</main>`,
  };
}

function staticPage(path, html, extra) {
  const header = html.match(/<header class="site-header">[\s\S]*?<\/header>/)?.[0].replace(scripts, "");
  const footer = html.match(/<footer class="official-bottom-bar">[\s\S]*?<\/footer>/)?.[0]
    .replace('class="official-bottom-bar"', 'class="site-footer official-bottom-bar"');
  if (path === "/creatures/weather/") return { ...weatherPage(html), header, footer };
  const head = html.match(/<head>[\s\S]*?<\/head>/)[0];
  const main = marketBodies[path] ?? html.match(/<main\b[^>]*>[\s\S]*?<\/main>/)[0].replace(scripts, "")
    .replace(/href="(\/mutual\/[^"]*)"/g, (_, href) => `href="${legacyLink(href)}"`);
  const canonical = head.match(/<link rel="canonical" href="([^"]+)"/)[1];
  const noindex = path === "/404.html" || /<meta name="robots" content="noindex"/.test(head);
  const metadata = head.match(/<title>[\s\S]*?<\/title>|<meta (?:name="description"|property="og:[^"]+")[^>]*>|<link rel="canonical"[^>]*>/g);
  if (noindex) metadata.push('<meta name="robots" content="noindex">');
  const fallbackStyles = (head.match(styles) ?? []).filter(tag => tag.includes('href="/_astro/')).join("\n");
  return {
    canonical, noindex, metadata: metadata.join("\n  "), fallbackStyles, header, footer,
    main: extra ? main.replace("</main>", () => extra + "</main>") : main,
  };
}

function shell(page, resources, stage1) {
  const links = navigation.filter(([, href]) => !stage1 || href === "/" || href === "/creatures/");
  return `<!doctype html>
<html lang="zh-CN" data-theme="day">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  ${page.metadata}
  ${resources}
  <noscript>${page.fallbackStyles}
    <style>
      .static-nav { display: flex; flex-wrap: wrap; gap: 8px 16px; max-width: 72rem; margin: auto; padding: 1rem; }
      .static-nav a { text-decoration: underline; }
      .app-main { min-width: 0; }
    </style>
  </noscript>
</head>
<body>
  <div id="app">${page.header ?? `<nav class="static-nav" aria-label="站内导航">${links.map(([label, href]) => `<a href="${href}">${label}</a>`).join("")}</nav>`}
    ${page.main}
    ${page.footer ?? ""}
  </div>
</body>
</html>
`;
}

async function writeSitemaps(urls) {
  const namespace = "http://www.sitemaps.org/schemas/sitemap/0.9";
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  await Promise.all([
    writeFile(join(output, "sitemap-index.xml"), `${xml}<sitemapindex xmlns="${namespace}"><sitemap><loc>${site}/sitemap-0.xml</loc></sitemap></sitemapindex>\n`),
    writeFile(join(output, "sitemap-0.xml"), `${xml}<urlset xmlns="${namespace}">\n${urls.sort().map(url =>
      `  <url><loc>${escape(url)}</loc></url>`).join("\n")}\n</urlset>\n`),
  ]);
}

async function buildStaticPages(stage1) {
  const index = await readFile(join(viteOutput, "index.html"), "utf8");
  const entryScripts = (index.match(scripts) ?? []).filter(tag => /\bsrc=/.test(tag));
  const entryStyles = index.match(styles) ?? [];
  const headLinks = index.match(/<link\b[^>]*\brel=["'](?:icon|preconnect)["'][^>]*>/gi) ?? [];
  const themeScript = index.match(/<script id="wiki-theme">[\s\S]*?<\/script>/)?.[0];
  if (!entryScripts.length || !entryStyles.some(tag => tag.includes('href="/assets/')) || !themeScript) {
    throw new Error("H5 构建入口缺少 JavaScript 或样式资源");
  }
  const resources = [themeScript, ...headLinks, ...entryStyles, ...entryScripts].join("\n  ");

  // 使用当前源码渲染正文和分享信息，避免 H5 与 Astro 各自维护同一批静态模板。
  const { build } = await import("astro");
  await build({ root, outDir: astroOutput, logLevel: "warn" });
  const files = await outputFiles(astroOutput);
  const htmlFiles = files.filter(file => file.endsWith(".html") &&
    (!stage1 || /^(?:index\.html|404\.html|creatures\/(?:\d+\/)?index\.html)$/.test(file)));

  const data = join(output, "data");
  const manifest = await buildWikiData(data);
  const dataset = async key => JSON.parse(await readFile(join(output, manifest.basePath.slice(1), manifest.files[key]), "utf8"));
  const extras = new Map();
  if (!stage1) {
    const [gardening, shop] = await Promise.all([dataset("gardening"), dataset("shop")]);
    extras.set("/gardening/", gardeningBody(gardening));
    extras.set("/gardening/flowers/crossbreeding/", crossbreedingBody(gardening));
    extras.set("/shop/", shopBody(shop));
  }

  for (const entry of await readdir(output)) {
    if (entry !== "data") await rm(join(output, entry), { recursive: true });
  }
  await cp(viteOutput, output, { recursive: true });
  if (existsSync(join(publicDir, "assets"))) {
    await cp(join(publicDir, "assets"), join(output, "assets"), {
      recursive: true,
      filter: path => !sourceOnlyFiles.has(relative(publicDir, path).split(sep).join("/")),
    });
  }
  if (existsSync(join(publicDir, "_redirects"))) await cp(join(publicDir, "_redirects"), join(output, "_redirects"));
  await Promise.all([
    ...["robots.txt", "_headers"].map(file => cp(join(publicDir, file), join(output, file))),
    ...files.filter(file => /^_astro\/.*\.(css|woff2?|ttf|otf)$/.test(file)).map(async file => {
      const target = join(output, file);
      await mkdir(dirname(target), { recursive: true });
      await cp(join(astroOutput, file), target);
    }),
  ]);

  const urls = [];
  for (const file of htmlFiles.sort()) {
    const path = "/" + file.replace(/(^|\/)index\.html$/, "$1");
    const page = staticPage(path, await readFile(join(astroOutput, file), "utf8"), extras.get(path));
    const target = join(output, file);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, shell(page, resources, stage1));
    if (!page.noindex && page.canonical === site + path) urls.push(page.canonical);
  }
  await writeSitemaps(urls);
  await rewritePngOutput(output, await outputFiles(output));
  await verifyH5(output);
  console.log(`H5 静态输出 ${htmlFiles.length} 个 HTML，站点地图收录 ${urls.length} 个地址`);
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { stage1: { type: "boolean" } } });
  await buildStaticPages(values.stage1);
}
