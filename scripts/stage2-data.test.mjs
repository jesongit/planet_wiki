import assert from "node:assert/strict";
import { execFileSync, execSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { decorationChoices } from "../apps/uni/src/shared/decoration.ts";
import { searchWiki } from '../apps/uni/src/shared/search.ts';
import { withPetuniaRoutes } from '../src/lib/flower-routes.ts';
import { buildCatalogIndex } from '../functions/_lib/catalog.ts';
import { validateShopItems } from '../functions/_lib/validate.ts';
import { outputFiles, publishedDataFiles, sourceOnlyFiles } from "./pages-assets.mjs";
import consignmentCatalog from "../src/data/consignment-catalog.ts";
import { auditDataImages, compareDataImages, privateOutputFiles } from "./verify-pages-output.mjs";

const rendered = "apps/uni/dist/static-astro";
const staticData = join(rendered, "data");
const starterData = "apps/uni/dist/starter/data";
const data = "dist-h5/data";
const read = (directory, file) => JSON.parse(readFileSync(join(directory, file), "utf8"));
const manifest = () => read(data, "manifest.json");
const versionDir = ({ hash }) => join(data, "v", hash);

test("H5 及微信小程序构建产物齐全并通过发布校验", () => {
  for (const file of [join(rendered, "index.html"), join(starterData, "manifest.json"), "dist-h5/index.html", "dist-mp-weixin/app.json"]) {
    assert.ok(existsSync(file), `缺少构建产物 ${file}`);
  }
  execSync("pnpm verify:output", { stdio: "pipe" });
});

test("攻略表格的微信卡片布局不覆盖 H5 表头与行列", () => {
  const css = readdirSync("dist-h5/assets").filter(name => name.endsWith(".css"))
    .map(name => readFileSync(join("dist-h5/assets", name), "utf8")).join("\n");
  assert.match(css, /\.guide-row\s*\{\s*display:\s*table-row/);
  assert.doesNotMatch(css, /uni-page-body\s+\.guide-(?:table|body|cell)\b/);
  const wxss = readFileSync("dist-mp-weixin/app.wxss", "utf8");
  assert.match(wxss, /page\s+\.guide-table\s+\.guide-header\s*\{\s*display:\s*none/);
  assert.match(wxss, /page\s+\.guide-body\s+\.guide-row\s*\{\s*display:\s*grid/);
});

test("微信小程序搜索组件同时编译键盘确认与搜索按钮", () => {
  const template = readFileSync("dist-mp-weixin/components/SearchField.wxml", "utf8");
  assert.match(template, /<input\b(?=[^>]*confirm-type="search")(?=[^>]*bindconfirm=)/);
  assert.match(template, /<button\b[^>]*bindtap=[^>]*>搜索<\/button>/);
});

test("全站搜索索引与静态渲染数据对账", () => {
  assert.deepEqual(read(data, "search-index.json"), read(staticData, "search-index.json"));
});

test("H5 静态页使用 48 像素图标并异步加载 Windfonts", () => {
  for (const file of ["index.html", "creatures/index.html"]) {
    const html = readFileSync(join("dist-h5", file), "utf8");
    assert.match(html, /<link\b(?=[^>]*rel="icon")(?=[^>]*sizes="48x48")[^>]*href="\/assets\/official\/hyg-favicon-48\.png"/);
    assert.match(html, /<link\b(?=[^>]*rel="stylesheet")(?=[^>]*media="print")(?=[^>]*fetchpriority="low")(?=[^>]*onload="this\.media='all'")[^>]*href="https:\/\/cn\.windfonts\.com\/api\/css\?/);
  }
});

test("市场词表与静态渲染数据对账，寄售预构建目录与 Functions 一致", () => {
  for (const file of readdirSync(join(staticData, "market")).filter(file => file.endsWith(".json"))) {
    assert.deepEqual(read(data, "market/" + file), read(staticData, "market/" + file));
  }
  const current = manifest();
  assert.deepEqual(read(versionDir(current), current.files.consignmentCatalog),
    { dataRevision: consignmentCatalog.dataRevision, items: consignmentCatalog.items });
});

test("九份公开数据继续使用原有内容与路径", () => {
  for (const file of publishedDataFiles) assert.deepEqual(read(data, file), read(staticData, file), file);
  assert.ok(!("inHomepageCodex" in read(data, "creatures.json")[0]));
});

test("manifest 清单与分块完整，目录 ID 唯一", () => {
  const current = manifest();
  const { thumbnails, ...shared } = current;
  assert.equal(thumbnails.hash, current.hash);
  assert.deepEqual(read(starterData, "manifest.json"), shared, "微信启动数据与 H5 应使用同版清单");
  const { schemaVersion, dataVersion, hash, basePath, files } = current;
  assert.equal(schemaVersion, 1);
  assert.equal(dataVersion, "1807739");
  assert.match(hash, /^[a-f0-9]{10}$/);
  assert.equal(basePath, `/data/v/${hash}`);
  assert.deepEqual(Object.keys(files).sort(), [
    "fieldSeason", "fieldUses", "fieldLuca", "fieldRecorder", "fieldEconomy", "fieldFriends", "fieldSouvenirs",
    "fieldHomes", "fieldHair", "fieldCooking", "fieldVoyage", "fieldIslets", "fieldCodes",
    "home", "searchIndex", "creatures", "creaturesIndex", "cooking", "cookingIndex", "cookingCalculator", "neighbors", "neighborsIndex", "gardening", "achievements", "events", "world", "shop",
    "furnitureSets", "furnitureIndex", "furnitureChunks", "appearanceSets", "appearanceIndex", "appearanceChunks",
    "actions", "bazaar-shop", "design-cards", "loomix-shopping", "gift-boxes", "entertainment", "planet-decorations", "avatars",
    "titles", "building-blueprints", "ground-designs", "starseaTravel", "cultivation", "decoration", "cookingValue", "consignmentCatalog",
  ].sort());

  const directory = versionDir(current);
  const names = Object.values(files).flat();
  assert.equal(new Set(names).size, names.length);
  assert.deepEqual(readdirSync(directory, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath, entry.name).slice(directory.length + 1).replaceAll("\\", "/")).sort(), [...names].sort());
  const contents = new Map(names.map(name => {
    assert.match(name, /^(?:[\w-]+\/)*[\w-]+\.json$/);
    const content = read(directory, name);
    assert.deepEqual(read(join(starterData, "v", hash), name), content, `微信构建与 H5 数据分片 ${name}`);
    return [name, content];
  }));
  const uniqueIds = (rows, name, field = "id") => {
    assert.ok(rows.length > 0, name);
    assert.ok(rows.every(row => Number.isInteger(row[field])), name);
    assert.equal(new Set(rows.map(row => row[field])).size, rows.length, name);
  };
  for (const [kind, id] of [['creatures', 'id'], ['neighbors', 'npcId']]) {
    const full = contents.get(files[kind]);
    const list = contents.get(files[kind + 'Index']);
    assert.deepEqual(list.map(row => row[id]), full.map(row => row[id]));
    assert.ok(JSON.stringify(list).length < JSON.stringify(full).length, `${kind} 列表必须比详情小`);
  }
  for (const [key, name] of Object.entries(files).filter(([key]) => key.startsWith('field'))) {
    assert.equal(name, `field/${key.slice(5).toLowerCase()}.json`);
    assert.deepEqual(contents.get(name), read(staticData, name));
  }
  const { calendar, leaving, creatures } = contents.get(files.fieldSeason);
  const preview = contents.get(files.home).seasonPreview;
  assert.deepEqual(preview.calendar, calendar);
  const seasonal = new Set(creatures.filter(row => row.s1).map(row => row.id));
  for (const [season, ids] of Object.entries(leaving)) assert.deepEqual(preview.leaving[season], ids.filter(id => !seasonal.has(id)));
  assert.ok(!preview.leaving['夏季'].includes(44155));
  assert.equal(current.homeSeason, true);
  assert.deepEqual(contents.get(files.home).season.chapters.map(chapter => chapter.id), contents.get(files.world).season.chapters.map(chapter => chapter.id));
  uniqueIds(contents.get(files.creatures), "creatures");
  uniqueIds(contents.get(files.cooking).recipes, "recipes");
  uniqueIds(contents.get(files.cooking).otherFoods, "otherFoods");
  uniqueIds(contents.get(files.neighbors), "neighbors", "npcId");
  uniqueIds(contents.get(files.achievements), "achievements");

  for (const kind of ["furniture", "appearance"]) {
    const source = read(staticData, kind + ".json");
    const index = contents.get(files[kind + "Index"]);
    const sets = contents.get(files[kind + "Sets"]);
    const chunks = files[kind + "Chunks"].map((name, i) => {
      assert.equal(name, `${kind}-chunk-${i}.json`);
      return contents.get(name);
    });
    const items = chunks.flat();
    uniqueIds(sets, kind + " sets");
    uniqueIds(items, kind + " items");
    uniqueIds(index, kind + " index");
    assert.equal(sets.length, source.sets.length);
    assert.deepEqual(index.map(item => item.mats ?? []), items.map(item => item.mats ?? []), `${kind} 列表材料必须完整，无需二次分片请求`);
    assert.deepEqual(sets.map(s => s.members.map(m => m.id)), source.sets.map(s => s.members.map(m => m.id)));
    assert.equal(items.length, source.items.length);
    assert.deepEqual(index.map(({ id, chunk }) => [id, chunk]),
      chunks.flatMap((rows, i) => rows.map(({ id }) => [id, i])));
    for (const chunk of chunks.slice(0, -1)) assert.equal(chunk.length, 120);
    assert.ok(chunks.at(-1).length > 0 && chunks.at(-1).length <= 120);
  }
});

test("页面所需的跨数据关联在构建期完成", () => {
  const current = manifest();
  const { files } = current;
  const version = versionDir(current);
  const readVersion = key => read(version, files[key]);
  const koi = readVersion("creatures").find(({ id }) => id === 41001);
  assert.equal(koi.creatureDisplayNumber.number, 1);
  assert.ok(koi.inHomepageCodex && koi.codexFacts.specs.length);
  const home = readVersion("home");
  assert.ok(home.codexHubEntries.length && home.navigation.some(group => group.links.some(([, href]) => href === "/guides/decoration/")));
  assert.ok(!home.navigation.some(group => group.links.some(([, href]) => href === "/about/")));
  assert.deepEqual(Object.fromEntries(home.codexHubEntries.map(({ category, total }) => [category, total])), {
    creatures: 317, "crop-variants": 85, flowers: 93, cooking: 157, furniture: 965, appearance: 690, materials: 40,
  });
  assert.ok(home.announcement.entries.length && home.birthdays.some(birthday => birthday.name === "鹊可"));
  const travel = readVersion("starseaTravel");
  assert.deepEqual(travel.maps.map(map => map.id), ["hexia", "tafa", "hexia-h84"]);
  assert.ok(travel.maps.every(map => map.points.length === 12 && map.encounters.length === 3));
  assert.equal(travel.maps[2].background.src, "assets/starsea-map/hexia-h84.png.webp");
  assert.equal(travel.maps[2].points.find(pin => pin.id === 23).unlockVisits, 8);
  assert.ok(travel.maps[0].encounters.some(encounter => encounter.note === "家园在禾夏时除外"));
  assert.ok(travel.islands.some(island => island.id === 88 && island.mapped && island.zone === travel.maps[2].name && island.islandType === "矿石"));
  assert.ok(travel.islands.some(island => island.id === 81 && !island.mapped && island.zone === travel.maps[2].name && island.region === "友邻相关"));
  assert.ok(travel.seeds.some(seed => seed.source === "丰饶宝箱" && seed.quantity > 0));
  assert.ok(travel.islands.some(island => island.resources?.abundanceChest?.length));
  assert.ok(readVersion("cultivation").some(group => group.routes.some(route => route.steps.length > 1)));
  assert.ok(readVersion("decoration").plans.some(plan => plan.requirements.some(rule => rule.candidateKey)));
  assert.equal(readVersion("cookingValue").proficiencyBonuses.length, 4);
  assert.deepEqual(readVersion("cooking").starLevels, [1, 2, 3, 4]);
  assert.ok(readVersion("design-cards").every(card => card.relatedHref.startsWith("/furniture/")));
  assert.ok(readVersion("cooking").recipes.some(recipe => recipe.ingredients
    .some(slot => slot.options.some(item => item.icon && item.source))));
  assert.ok(readVersion("neighbors").some(neighbor => neighbor.avatar && neighbor.prefs.like.some(gift => gift.href)));
  const garden = readVersion("gardening");
  assert.ok(garden.flowers.some(flower => flower.flowerInHomepageCodex));
  const flowerIds = new Set(garden.flowers.map(({ plantId }) => plantId));
  assert.ok(garden.flowerRecipes.length && garden.flowerRecipes.every(({ recipes }) =>
    recipes.every(({ parentA, parentB, result }) => [parentA, parentB, result].every(id => flowerIds.has(id)))));
  assert.ok(readVersion("world").season.chapters.some(chapter => chapter.questTitles.length));
  const furniture = files.furnitureChunks.flatMap(name => read(version, name));
  assert.ok(furniture.some(item => item.questTitles.length));
  assert.ok(furniture.some(item => item.neighborSources.some(source => source.href)));
  assert.ok(furniture.some(item => item.codexFacts));
});

test("家具索引的小类、颜色和材质及默认顺序与 Astro 一致", () => {
  const current = manifest();
  const furniture = read(versionDir(current), current.files.furnitureIndex);
  const astro = read(rendered, "furniture/search/index.json");
  assert.deepEqual(furniture.map(({ id, filterValues }) => [id, filterValues]),
    astro.map(row => [row[0], { subcategory: row[9], color: row[10], material: row[11] }]));
  assert.ok(furniture.some(({ filterValues }) => filterValues.subcategory.split("、").includes("日用装饰")));
  assert.ok(furniture.some(({ filterValues }) => filterValues.material.split("、").includes("纸质")));
  assert.ok(furniture.some(({ filterValues }) => filterValues.color.includes("、")));
});

test("家装候选保留主题标签和最低正价，先比较匹配数量再比较价格", () => {
  const current = manifest();
  const { plans, items, candidates } = read(versionDir(current), current.files.decoration);
  const prices = new Map();
  for (const { itemId, rawField10: price } of read("public/data", "shop.json").rows) {
    if (price > 0 && price < (prices.get(itemId) ?? Infinity)) prices.set(itemId, price);
  }
  assert.ok(Object.values(items).some(item => item.shopPrice && item.themeTags?.length));
  for (const item of Object.values(items)) assert.equal(item.shopPrice, prices.get(item.id), item.name);
  assert.ok(plans.some(({ theme, requirements }) => theme.length > 1 && requirements.some(({ candidateKey }) =>
    decorationChoices(candidates[candidateKey] ?? [], items, theme).some(choice => choice.status.label === "部分符合要求"))));

  const sample = {
    1: { name: "木椅", themeTags: ["木制"], shopPrice: 40 },
    2: { name: "绿木椅", themeTags: ["绿色", "木制"], shopPrice: 1200 },
    3: { name: "绿木灯", themeTags: ["绿色", "木制"], shopPrice: 100 },
    4: { name: "木桌", themeTags: ["木制"] },
    5: { name: "玻璃灯", themeTags: ["玻璃"], shopPrice: 10 },
    6: { name: "木灯", themeTags: ["木制"], shopPrice: 40 },
  };
  const ids = [2, 6, 5, 4, 3, 1];
  const choices = decorationChoices(ids, sample, ["绿色", "木制"]);
  assert.deepEqual(choices.map(({ value }) => value), [3, 2, 6, 1, 4, 5]);
  assert.deepEqual(choices.map(({ status }) => status.label), [
    "完全符合要求", "完全符合要求", "部分符合要求", "部分符合要求", "部分符合要求", "不符合要求",
  ]);
  assert.equal(choices[1].pickerLabel, "绿木椅 · 完全符合要求 · 1,200 碎钱");
  assert.equal(choices[4].price, undefined);
  assert.deepEqual(decorationChoices(ids, sample, []).map(({ value, status }) => [value, status]),
    [5, 6, 1, 3, 2, 4].map(id => [id, undefined]));
});

test("矮牵牛三组配方合为浅蓝路线，已发布的旧分片能按同版花株补齐", async () => {
  const current = manifest();
  const garden = read(versionDir(current), current.files.gardening);
  const groups = read(versionDir(current), current.files.cultivation);
  const old = groups.filter(g => g.species !== "矮牵牛");
  const { routes } = groups.find(g => g.species === "矮牵牛");
  assert.equal(routes.length, 1);
  assert.equal(routes[0].goal.plantId, 56050);
  assert.deepEqual(routes[0].steps.map(step => step.map(f => f.plantId)),
    [[52078, 52078, 56048], [52072, 52075, 56049], [56049, 56048, 56050]]);
  assert.equal(await withPetuniaRoutes(groups, () => assert.fail("已含路线无需加载园艺")), groups);
  assert.deepEqual(await withPetuniaRoutes(old, async () => garden), groups);
  assert.equal(await withPetuniaRoutes(old, async () => { throw Error("offline"); }), old);
  garden.flowers.find(f => f.plantId === 52075).flowerInHomepageCodex = false;
  assert.equal(await withPetuniaRoutes(old, async () => garden), old);
});

test("矮牵牛有六色花株，格连商店仅接受配置内的三种种子", () => {
  const current = manifest();
  const index = read(versionDir(current), current.files.searchIndex);
  const seeds = [52074, 52077, 52080];
  const directory = buildCatalogIndex(read(data, "market/catalog.json"));
  const results = searchWiki(index, "矮牵牛", Infinity);
  assert.equal(results.filter(entry => entry.kind === "flower").length, 6);
  assert.equal(results.filter(entry => entry.kind === "shop").length, 3);
  assert.deepEqual(directory.catalog.shop.items.filter(item => item.name.includes("矮牵牛")).map(item => item.itemId), seeds);
  for (const mode of ["manual", "world"]) {
    const items = seeds.map(itemId => ({ itemId }));
    assert.deepEqual(validateShopItems(items, directory, mode), { ok: true, value: items });
    for (const itemId of [52072, 52073, 56050, 310227]) assert.ok(!validateShopItems([{ itemId }], directory, mode).ok);
  }
});

test("发布数据边界与格连商店视图模型", async () => {
  const files = await outputFiles("dist-h5");
  assert.deepEqual(privateOutputFiles(files), []);
  for (const path of sourceOnlyFiles) assert.ok(!existsSync(join("dist-h5", path)), path);
  const current = manifest();
  const shop = read(versionDir(current), current.files.shop);
  assert.deepEqual(Object.keys(shop).sort(), ["groups", "products", "shelves"]);
  assert.ok(shop.products.some(product => product.offers.some(offer => offer.conditions.length)));
  assert.doesNotMatch(JSON.stringify(shop), /"(?:evidence|rawField10|itemFallbacks|cond17|cond23|parameterRaw|conditionTree)"\s*:/);
});

test("图片引用有资源可用，原包纹理标识与静态渲染数据一致", async t => {
  const [h5, astro] = await Promise.all([compareDataImages("dist-h5"), auditDataImages(rendered)]);
  assert.ok(h5.checked > 0);
  assert.deepEqual(h5.clientPaths, astro.clientPaths);
  t.diagnostic(`H5 检查 ${h5.checked} 个发布图片路径，${h5.missing.length} 断图；` +
    `${h5.clientPaths.size} 个原包纹理标识同 Astro，静态基线有 ${astro.missing.length} 个缺失的发布图片路径。`);
  assert.deepEqual(h5.newMissing, []);
});

test("稀疏检出按当前版本对照 Astro 的 JSON 和 HTML，仍拒绝新增断图", async t => {
  const directory = mkdtempSync("dist-h5-image-audit-");
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const output = join(directory, "h5");
  const baseline = join(directory, "astro");
  const current = "data/v/aaaaaaaaaa/guides/decoration.json";
  const previous = "data/v/bbbbbbbbbb/guides/decoration.json";
  for (const dir of [dirname(join(output, current)), dirname(join(output, previous)), join(baseline, "data"), join(baseline, "guides", "other")]) {
    mkdirSync(dir, { recursive: true });
  }
  const json = (dir, path, value) => writeFileSync(join(dir, path), JSON.stringify(value));
  json(output, "data/manifest.json", { hash: "aaaaaaaaaa" });
  json(output, current, ["assets/tracked.png", "assets/from-data.png", "assets/from-page.png", "assets/new.png"]);
  json(output, previous, ["assets/previous.png"]);
  json(baseline, "data/legacy.json", ["assets/from-data.png"]);
  writeFileSync(join(baseline, "guides/other/index.html"), '<img src="/assets/from-page.png.webp">');

  const sparse = new Map([["assets/tracked.png", true]]);
  const result = await compareDataImages(output, baseline, undefined, sparse);
  assert.equal(result.checked, 4);
  assert.deepEqual(result.newMissing, [["assets/new.png", current]]);
  const complete = await compareDataImages(output, baseline, undefined, new Map([["assets/tracked.png", false]]));
  assert.deepEqual(complete.newMissing, complete.missing);
});

test("搜索索引覆盖各大类，三色锦鲤可用首字母或全拼检索", () => {
  const current = manifest();
  const index = read(versionDir(current), current.files.searchIndex);
  const kinds = new Set(index.map(({ kind }) => kind));
  for (const kind of ["creature", "recipe", "other-food", "furniture", "furniture-set", "appearance", "appearance-set",
    "crop", "crop-variant", "flower", "growth-chain", "gathering", "neighbor", "achievement", "event", "milestone",
    "world-activity", "world-island", "shop", "starsea-island", "page", "actions", "design-cards", "titles",
    "avatars", "bazaar-shop", "loomix-shopping", "gift-boxes", "entertainment", "ground-designs", "planet-decorations", "building-blueprints"]) assert.ok(kinds.has(kind), kind);
  assert.ok(!kinds.has("redeem-code"));
  const home = read(versionDir(current), current.files.home);
  assert.ok(!("codes" in home) && !("redeemGuide" in home));
  assert.doesNotMatch(JSON.stringify([home, index]), /兑换码|福利|\/guides\/codes\/|homeCodesDesk|home-code-|ms-code-end/);
  const site = read(data, 'search-index.json');
  const embedded = {
    fieldUses: '/gathering/?tool=uses',
    fieldFriends: '/neighbors/',
    fieldCooking: '/cooking/?tool=cooking',
    fieldHair: '/gardening/flowers/?tool=hair',
    fieldHomes: '/guides/decoration/?tool=homes',
  };
  for (const [keyword, href, uniPath] of [
    ['物品用途', embedded.fieldUses, '/pages/gathering/index?tool=uses'],
    ...['友邻来信', '全部来信', '搜索全部来信'].map(name => [name, embedded.fieldFriends, '/pages/neighbors/index']),
    ...['记录员奖励', '记录员等级与奖励', '记录员登记奖励'].map(name => [name, '/guides/recorder/', '/pages/field/recorder']),
  ]) {
    const entry = searchWiki(index, keyword).find(item => item.href === href);
    assert.equal(entry?.uniPath, uniPath, keyword);
    assert.ok(site.rows.some(row => row[2] === href && row[3].includes(keyword)), keyword);
    if (keyword.startsWith('记录员')) assert.equal(entry.name, '记录员登记奖励');
  }
  const topics = Object.keys(current.files).filter(key => key.startsWith('field'));
  assert.equal(topics.length, 13);
  for (const links of [index.map(entry => entry.href), site.rows.map(row => row[2])]) {
    assert.ok(!links.some(href => href.startsWith('/guides/codes/')));
    // 换季清单已下线：搜索与站内链接不再出现旧专题页或换季参数。
    assert.ok(!links.some(href => href.includes('season=') || href === '/guides/season/'), '换季链接已下线');
    for (const key of topics) {
      if (key === 'fieldSeason') continue; // 数据仍随包发布，供图鉴奖励与经济指南使用；无独立页面。
      const legacy = `/guides/${key.slice(5).toLowerCase()}/`;
      const href = embedded[key] ?? legacy;
      assert.equal(links.includes(href), key !== 'fieldCodes', href);
      if (embedded[key]) assert.ok(!links.includes(legacy), legacy);
    }
  }
  assert.equal(new Set(index.map(({ id, kind }) => `${kind}/${id}`)).size, index.length);
  for (const { id, name, py, href, uniPath } of index) {
    assert.ok(id && name && typeof py === "string");
    assert.ok(href.startsWith("/") && uniPath.startsWith("/pages/"));
  }
  for (const { id, href, uniPath } of index.filter(entry => entry.kind === "recipe")) {
    assert.match(String(id), /^\d+$/);
    assert.equal(href, `/cooking/#recipe-${id}`);
    assert.equal(uniPath, `/pages/cooking/index#recipe-${id}`);
  }
  assert.equal(home.codexHubEntries.find(entry => entry.category === "cooking")?.href, "/cooking/");
  assert.ok(!index.some(entry => entry.href.startsWith("/guides/cooking-value") || entry.uniPath.startsWith("/pages/guides/cooking-value")));
  assert.doesNotMatch(JSON.stringify(home.navigation), /guides\/cooking-value|烹饪菜肴/);
  const islands = index.filter(entry => entry.kind === "starsea-island");
  assert.equal(islands.length, 85);
  for (const { id, href, uniPath } of islands) {
    assert.equal(href, "/starsea-travel/islands/#island-" + id);
    assert.equal(uniPath, "/pages/starsea-travel/islands#island-" + id);
  }
  const koi = index.find(({ kind, id }) => kind === "creature" && id === 41001);
  assert.equal(koi.name, "三色锦鲤");
  assert.equal(koi.displayNumber, 1);
  assert.equal(koi.href, "/creatures/?id=41001");
  assert.equal(koi.uniPath, "/pages/creatures/index?id=41001");
  for (const query of ["sj", "jinli", "ssjl", "sansejinli"]) {
    assert.ok(index.filter(({ py }) => py.includes(query)).includes(koi), query);
  }
});

test('娱乐用具两份索引均能从误记名找到正式条目，跳转保留物品锚点', () => {
  const current = manifest();
  const entries = read(versionDir(current), current.files.entertainment);
  const index = read(versionDir(current), current.files.searchIndex);
  const site = read(data, 'search-index.json');
  const tools = index.filter(entry => entry.kind === 'entertainment');
  assert.equal(tools.length, 44);
  assert.deepEqual(tools.map(row => row.id), entries.map(row => row.id));
  assert.deepEqual(tools.filter(row => row.aliases).map(row => row.id), [90053]);
  assert.ok(searchWiki(index, '娱乐用具').some(row => row.kind === 'page' && row.href === '/entertainment/'));
  assert.ok(site.rows.some(row => row[2] === '/entertainment/' && row[3].includes('娱乐用具')));
  const href = '/entertainment/#catalog-90053';
  for (const query of ['优美比波', '优美波比', '90053', '#90053', 'ymbb']) {
    const hit = searchWiki(index, query).find(row => row.kind === 'entertainment' && row.id === 90053);
    assert.equal(hit?.name, '优美比波', query);
    assert.equal(hit.href, href);
    assert.equal(hit.uniPath, '/pages/catalog/supplemental?view=entertainment#catalog-90053');
  }
  const rows = site.rows.filter(row => site.groups[row[0]] === '娱乐用具');
  assert.equal(rows.length, tools.length);
  assert.deepEqual(rows.filter(row => row[3].includes('优美波比')).map(row => row[2]), [href]);
  const hit = rows.find(row => row[2] === href);
  assert.equal(hit[1], '优美比波');
  assert.ok(hit[3].includes('优美比波'));
  assert.ok(hit[4].split(' ').includes('90053'));
});

test("独立构建支持自定义输出、稳定哈希和旧版本保留窗口", t => {
  const output = mkdtempSync(join("apps/uni/dist", "stage2-"));
  t.after(() => rmSync(output, { recursive: true }));
  const build = (...args) => execFileSync(process.execPath, ["scripts/build-wiki-data.mjs", "--out", output, ...args]);
  build();
  const first = read(output, "manifest.json");
  const { thumbnails, ...dataOnly } = manifest();
  assert.equal(thumbnails.hash, first.hash);
  assert.ok(Object.values(thumbnails.icons).length > 0);
  for (const id of Object.values(thumbnails.icons)) {
    assert.match(id, /^[0-9a-f]{24}$/);
    assert.ok(existsSync(`dist-h5/thumbnails/${id}.webp`));
  }
  assert.deepEqual(first, dataOnly);
  for (const file of publishedDataFiles) assert.deepEqual(readFileSync(join(output, file)), readFileSync(join("public/data", file)));
  for (const [hash, time] of [["1111111111", 1000], ["2222222222", 2000]]) {
    const directory = join(output, "v", hash);
    mkdirSync(directory);
    utimesSync(directory, time, time);
  }
  const retired = join(output, "v", "3333333333");
  mkdirSync(retired);
  writeFileSync(join(retired, "home.json"), JSON.stringify({ codes: [] }));
  build();
  assert.deepEqual(read(output, "manifest.json"), first);
  assert.deepEqual(readdirSync(join(output, "v")).sort(), ["2222222222", first.hash].sort());
  build("--keep-previous", "0");
  assert.deepEqual(readdirSync(join(output, "v")), [first.hash]);
});
