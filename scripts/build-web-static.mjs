import { existsSync } from "node:fs";
import { execFileSync } from 'node:child_process';
import { appendFile, cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { webEntry } from '../apps/uni/src/shared/web-entry.ts';
import { copyFirstIcons } from '../apps/uni/scripts/copy-first-icons.mjs';
import { buildWikiData } from "./build-wiki-data.mjs";
import { outputFiles, rewritePngOutput, sourceOnlyFiles } from "./pages-assets.mjs";
import { verifyH5 } from "./verify-pages-output.mjs";
import { installThumbnails } from './build-thumbnails.mjs';
import { buildPwa } from './build-pwa.mjs';

export { readCreatures } from "./build-wiki-data.mjs";

const root = new URL("../", import.meta.url);
const publicDir = fileURLToPath(new URL("public/", root));
const output = fileURLToPath(new URL("dist-h5/", root));
const astroSite = "https://xbgd.pid.im";
// 在 Astro 加载项目根目录环境变量前，固定本次 H5 构建的同源配置。
const sameOriginMarket = !process.env.VITE_API_BASE && !process.env.VITE_DATA_BASE;
const viteOutput = fileURLToPath(new URL("apps/uni/dist/h5/", root));
const astroOutput = fileURLToPath(new URL("apps/uni/dist/static-astro/", root));

const scripts = /<script\b[^>]*>[\s\S]*?<\/script>/gi;
const styles = /<link\b[^>]*\brel=["'](?:stylesheet|modulepreload)["'][^>]*>/gi;

function styleGuideLink(main, sourceClass, label) {
  const link = new RegExp(`(<a\\b[^>]*\\bclass="filter-quick-link )${sourceClass}\\b([^"]*"[^>]*>)[\\s\\S]*?<\\/a>`);
  return main.replace(link, `$1guide-quick-link$2${label}</a>`);
}

function staticPage(path, html) {
  const header = html.match(/<header class="site-header">[\s\S]*?<\/header>/)?.[0].replace(scripts, "");
  const footer = html.match(/<footer class="official-bottom-bar"[^>]*>[\s\S]*?<\/footer>/)?.[0]
    .replace('class="official-bottom-bar"', 'class="site-footer official-bottom-bar"');
  const head = html.match(/<head>[\s\S]*?<\/head>/)?.[0] ?? html;
  const metadata = head.match(/<title>[\s\S]*?<\/title>|<meta (?:name="(?:description|twitter:card|robots)"|property="og:[^"]+"|http-equiv="refresh")[^>]*>|<link rel="canonical"[^>]*>|<script\b[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/g) ?? [];
  if (path === "/404.html" && !metadata.some(tag => tag.includes('name="robots"'))) {
    metadata.push('<meta name="robots" content="noindex">');
  }
  let main = html.match(/<main\b[^>]*>[\s\S]*?<\/main>/)[0].replace(scripts, "");
  if (path === "/mutual/") {
    main = main.replace(/<span\b[^>]*>闲鱼<\/span>/g, "");
  }
  if (path === "/cooking/") {
    main = main.replace(/<details\b[^>]*\bclass="[^"]*\bcooking-staples\b[^"]*"[^>]*>[\s\S]*?<\/details>\s*/, "");
  }
  if (path === "/gardening/flowers/") {
    main = styleGuideLink(main, "flower-route-link", "杂交路线");
  }
  return {
    metadata: metadata.join("\n  "), header, footer, main,
    fallbackStyles: (head.match(styles) ?? []).filter(tag => tag.includes('href="/_astro/')).join("\n"),
  };
}

// 首次访问直接并行请求当前路由的静态依赖，不预取其他页面和动态导入。
async function routeHints() {
  const dir = join(viteOutput, 'assets');
  const names = await readdir(dir);
  const modules = new Map();
  for (const file of names.filter(name => /^pages-.*\.js$/.test(name))) {
    const js = await readFile(join(dir, file), 'utf8');
    const imports = [...js.matchAll(/\bimport\s*(?:\{[^}]*\}\s*from\s*)?["']\.\/([\w.-]+\.js)["']/g)]
      .map(match => match[1]).filter(name => !name.startsWith('index-') && names.includes(name));
    modules.set(file.split('.')[0], [...new Set([file, ...imports])]
      .map(name => `<link rel="modulepreload" href="/assets/${name}">`).join('\n  '));
  }
  return path => {
    const entry = webEntry(path);
    if (!entry) return '';
    const tags = [modules.get(entry.module) ?? ''];
    // 三个市场共用一个文档，浏览器才能读取片段。只提前取本次打开的公开榜单。
    if (entry.module === 'pages-mutual-mutual' && sameOriginMarket) {
      tags.unshift(`<script>
        (() => {
          const query = new URLSearchParams(location.search);
          const tab = location.hash.slice(1) || query.get('market-tab') || 'crops';
          const consign = tab === 'consignments';
          const paths = [];
          if (consign) paths.push('/api/market/consignments?view=index&preview=1');
          else if (tab === 'crops') paths.push('/api/market/crops');
          else if (tab === 'shop' && !['q','seed','shelf'].some(k => query.has(k))) paths.push('/api/market/shop?view=page&page=1');
          for (const path of paths) {
            const link = document.createElement('link');
            link.rel = 'preload'; link.as = 'fetch'; link.crossOrigin = 'anonymous'; link.href = path;
            document.head.appendChild(link);
          }
        })();
      </script>`);
    }
    return tags.join('\n  ');
  };
}

// 内联在入口资源之前，主脚本失效时仍能执行，忽略图片、字体及预加载失败。
function guardStartup() {
  let failed = false;
  const mounted = () => document.querySelector('.wiki-shell');
  function recover() {
    if (failed) return;
    failed = true;
    if (navigator.onLine && location.pathname !== '/' && location.pathname !== '/index.html') {
      location.replace('/');
      return;
    }
    const show = () => {
      const panel = document.createElement('main');
      panel.style.cssText = 'max-width:30em;margin:15vh auto;padding:1rem;color:#126365;background:white';
      panel.textContent = navigator.onLine ? '页面加载失败，请稍后重试。' : '暂时离线，请联网后重试。';
      const button = document.createElement('button');
      button.textContent = '重新加载';
      button.onclick = () => location.reload();
      panel.append(button);
      document.body.replaceChildren(panel);
    };
    if (document.body) show();
    else document.addEventListener('DOMContentLoaded', show, { once: true });
  }
  window.addEventListener('error', ({ target }) => {
    if (target?.matches?.('script[type=module][src^="/assets/"],link[rel=stylesheet][href^="/assets/"]') && !mounted()) recover();
  }, true);
  window.addEventListener('vite:preloadError', () => { if (!mounted()) recover(); });
  setTimeout(() => { if (!mounted()) recover(); }, 20000);
}

function shell(page, release, resources) {
  return `<!doctype html>
<html lang="zh-CN" data-theme="day">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="wiki-release" content="${release}">
  <link rel="manifest" href="/app.webmanifest">
  <link rel="apple-touch-icon" href="/assets/pwa/site-logo-180.png">
  <meta name="theme-color" content="#126365">
  <link rel="preload" as="fetch" href="/data/manifest.json" crossorigin="anonymous">
  ${page.metadata}
  <script>(${guardStartup.toString()})();</script>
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
  <div id="app"><noscript>${[page.header, page.main, page.footer].join('\n')
    .replace(/<\/?noscript\b[^>]*>/gi, '')
    .replace(/ data-(?:collection-scores|choices)="[^"]*"/g, '')}</noscript></div>
</body>
</html>
`;
}

// 无脚本页面不能靠 ?id= 选中条目，按 Astro 实际分页定位到对应卡片。
async function catalogTargets(files) {
  const targets = new Map();
  for (const file of files.filter(name => /^(?:creatures(?:\/page\/\d+)?|neighbors)\/index\.html$/.test(name))) {
    const page = '/' + file.slice(0, -'index.html'.length);
    const kind = file.split('/')[0];
    const html = await readFile(join(astroOutput, file), 'utf8');
    for (const [, id] of html.matchAll(/<article\b[^>]*\sid="item-(\d+)"/g)) {
      targets.set(`/${kind}/${id}`, `${page}#item-${id}`);
    }
  }
  return targets;
}

function catalogLinks(html, targets) {
  return html.replace(/\bhref="(\/(?:creatures|neighbors)\/(\d+))\/?(\?[^"#]*)?(#[^"]*)?"/g,
    (link, path, id, query = '', hash) => {
      const target = targets.get(path);
      if (!target) throw new Error(`无脚本列表缺少 ${path}`);
      const [page, anchor] = target.split('#');
      const fragment = hash === '#letters' && path.startsWith('/neighbors/') ? `letters-${id}` : anchor;
      return `href="${page}${query}#${fragment}"`;
    });
}

// Pages Functions 优先处理带查询参数的旧网址。纯静态环境只列出实际存在的 ID，
// 避免 :id 规则截获 /creatures/weather/ 等入口，或耗尽动态规则配额。
async function appendCatalogRedirects(targets) {
  const path = join(output, '_redirects');
  const rules = existsSync(path) ? (await readFile(path, 'utf8')).split(/\r?\n/).map(line => line.trim()) : [];
  const sources = new Set(rules.filter(line => line && !line.startsWith('#')).map(line => line.split(/\s+/)[0]));
  const added = [];
  for (const source of [...targets.keys()].sort()) {
    const [, kind, id] = source.split('/');
    for (const from of [source, `${source}/`]) {
      if (!sources.has(from)) added.push(`${from} /${kind}/?id=${id} 301`);
    }
  }
  if ([...sources].filter(from => !/[:*]/.test(from)).length + added.length > 2000) {
    throw new Error('静态跳转超出 Pages 2000 条限制');
  }
  if (added.length) await appendFile(path, `\n${added.join('\n')}\n`);
}

// 仅依据资料快照和页面源码的真实修改日期，避免每次部署刷新所有 lastmod。
async function sitemapDates() {
  const { dataVersion } = JSON.parse(await readFile(join(publicDir, 'data/meta.json'), 'utf8'));
  const snapshot = dataVersion.generatedAt?.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  const dates = new Map();
  try {
    // 浅克隆的边界提交会把全部文件显示为新增，排除这类无父提交记录。
    const history = execFileSync('git', ['log', '--min-parents=1', '--format=@%cs', '--name-only', '--', 'src/pages', 'public/data'],
      { cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
    let date;
    for (const line of history.split(/\r?\n/)) {
      if (line.startsWith('@')) date = line.slice(1);
      else if (line && !dates.has(line)) dates.set(line, date);
    }
  } catch {
    console.warn('无法读取 Git 历史，站点地图使用资料快照日期');
  }
  return url => {
    const path = new URL(url).pathname;
    const [, section, slug] = path.split('/');
    const page = path.replace(/\/page\/\d+\/$/, '/page/[page]/').replace(/\/sets\/\d+\/$/, '/sets/[id]/');
    const inputs = [`src/pages${page}index.astro`, `src/pages${page.slice(0, -1)}.astro`,
      `src/pages/${section}/_Catalog.astro`, `public/data/${section}.json`];
    if (section === 'guides' && slug) inputs.push('src/pages/guides/[slug].astro', `public/data/field/${slug}.json`);
    return [snapshot, ...inputs.map(key => dates.get(key))].filter(Boolean).sort().at(-1);
  };
}

async function buildStaticPages(stage1) {
  const index = await readFile(join(viteOutput, "index.html"), "utf8");
  const entryScripts = (index.match(scripts) ?? []).filter(tag => /\bsrc=/.test(tag));
  const entryStyles = index.match(styles) ?? [];
  const headLinks = index.match(/<link\b[^>]*\brel=["']icon["'][^>]*>/gi) ?? [];
  const themeScript = index.match(/<script id="wiki-theme">[\s\S]*?<\/script>/)?.[0];
  if (!entryScripts.length || !entryStyles.some(tag => tag.includes('href="/assets/')) || !themeScript) {
    throw new Error("H5 构建入口缺少 JavaScript 或样式资源");
  }
  const resources = [themeScript, ...headLinks, ...entryStyles, ...entryScripts].join("\n  ");

  // 使用当前源码渲染正文和分享信息，避免 H5 与 Astro 各自维护同一批静态模板。
  const { build } = await import("astro");
  // 无脚本回退仅从 head 提取样式链接，避免菜品详情等小体积样式内联后丢失。
  await build({ root, outDir: astroOutput, logLevel: "warn", build: { inlineStylesheets: "never" } });
  const files = await outputFiles(astroOutput);
  const targets = await catalogTargets(files);
  const htmlFiles = files.filter(file => file.endsWith(".html") &&
    (!stage1 || /^(?:index\.html|404\.html|creatures\/index\.html)$/.test(file)));

  const data = join(output, "data");
  const manifest = await buildWikiData(data);
  const hints = await routeHints();
  const release = `${manifest.hash}-${entryScripts.join('').match(/src="\/assets\/([^"/]+)"/)[1]}`;
  const routes = {};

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
    ...["robots.txt", "_headers", "sitemap-index.xml", "sitemap-0.xml"].map(file => cp(join(astroOutput, file), join(output, file))),
    ...files.filter(file => /^_astro\/.*\.(css|woff2?|ttf|otf)$/.test(file)).map(async file => {
      const target = join(output, file);
      await mkdir(dirname(target), { recursive: true });
      await cp(join(astroOutput, file), target);
    }),
  ]);

  const excludedFromSitemap = new Set();
  for (const file of htmlFiles.sort()) {
    const path = "/" + file.replace(/(^|\/)index\.html$/, "$1");
    const html = await readFile(join(astroOutput, file), "utf8");
    const target = join(output, file);
    await mkdir(dirname(target), { recursive: true });
    const redirect = ["/creatures/weather/", "/gardening/flowers/crossbreeding/", "/mutual/crops/", "/mutual/shop/"].includes(path);
    // 市场脚本须位于阻塞样式之前，避免浏览器等 CSS 下载后才发出行情请求。
    const preload = redirect ? '' : hints(path);
    if (!redirect && path !== '/404.html' && !path.startsWith('/mutual/')) {
      // 离线路由仅记录逻辑键。静态正文只给无脚本访问，交互页等运行时清单再取数据。
      routes[path] = (webEntry(path)?.keys ?? []).map(key => key === 'cooking' ? 'cookingIndex' : key)
        .filter(key => typeof manifest.files[key] === 'string');
    }
    const body = redirect ? html : shell(staticPage(path, catalogLinks(html, targets)), release, preload.startsWith('<script>')
      ? preload + '\n  ' + resources : resources + '\n  ' + preload);
    await writeFile(target, body);
    const head = body.match(/<head>[\s\S]*?<\/head>/)?.[0] ?? body;
    const canonical = head.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    if (/name="robots" content="noindex"/.test(head) || (canonical && new URL(canonical, astroSite).pathname !== path)) {
      excludedFromSitemap.add(astroSite + path);
    }
  }
  const sitemapPath = join(output, "sitemap-0.xml");
  const sitemap = await readFile(sitemapPath, "utf8");
  const lastModified = await sitemapDates();
  await writeFile(sitemapPath, sitemap.replace(/<url><loc>([^<]+)<\/loc>[\s\S]*?<\/url>/g, (entry, url) => {
    if (excludedFromSitemap.has(url)) return '';
    const date = lastModified(url);
    return date ? entry.replace('</loc>', `</loc><lastmod>${date}</lastmod>`) : entry;
  }));
  copyFirstIcons(output);
  await rewritePngOutput(output, await outputFiles(output));
  if (!stage1) await appendCatalogRedirects(targets);
  // 为清单和 worker 留出两个文件。缩略图会改写数据清单，必须先完成安装。
  if (!stage1) await installThumbnails(output, fileURLToPath(new URL('scripts/inputs/thumbnails-v1.json', root)), 2);
  await buildPwa(output, routes, release);
  await verifyH5(output, astroOutput);
  console.log(`H5 静态输出 ${htmlFiles.length} 个 HTML`);
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { stage1: { type: "boolean" } } });
  await buildStaticPages(values.stage1);
}
