import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { pngRenames, publishedDataFiles, rewritePngUrls, sourceOnlyFiles } from "./pages-assets.mjs";

import { fieldGuides } from '../src/lib/field-guides.ts';
import { compactCreatures, compactNeighbors } from './detail-projections.mjs';
import { buildRecipeIndex } from '../apps/uni/src/shared/recipe-index.ts';
import { buildCookingCalculator } from "../apps/uni/src/shared/cooking-calculator.ts";

const root = new URL("../", import.meta.url);
const source = fileURLToPath(new URL("public/data/", root));
const assets = fileURLToPath(new URL("public/assets/", root));
const defaultOut = fileURLToPath(new URL("dist-h5/data/", root));
const schemaVersion = 1;
const chunkSize = 120;

// Node 直接执行 Astro 已有的数据逻辑，只在加载这些模块时解析项目里的别名和无后缀导入。
const src = new URL("src/", root);
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(src.href)) {
      if (specifier.startsWith("@/")) {
        const extension = extname(specifier);
        const url = new URL(specifier.slice(2) + (extension ? "" : ".ts"), src);
        // Astro 的 Vite 导入允许省略 JSON 属性，Node 直接加载时需要补上。
        if (extension === ".json") return { ...next(url.href, context), importAttributes: { type: "json" } };
        return next(url.href, context);
      }
      if ((specifier.startsWith("./") || specifier.startsWith("../")) && !extname(specifier)) {
        return next(new URL(specifier + ".ts", context.parentURL).href, context);
      }
    }
    return next(specifier, context);
  },
});
const { buildVersionedModel, readCreatures } = await import("./wiki-data-model.mjs");
const { GET: siteSearchIndex } = await import("../src/pages/data/search-index.json.ts");
const { GET: marketCatalog } = await import("../src/pages/data/market/catalog.json.ts");
const { load } = await import("../src/lib/wiki.ts");
hooks.deregister();
export { readCreatures, marketCatalog };

export function emitVersioned(model, inputs) {
  const { furniture, appearance, ...datasets } = model;
  const { name, subtitle, chapters } = datasets.world.season;
  datasets.home = { ...datasets.home, season: {
    name, subtitle,
    chapters: chapters.map(({ id, volume, title, summary, taskCount, cardImage, photoImage }) =>
      ({ id, volume, title, summary, taskCount, cardImage, photoImage })),
  } };
  datasets.creaturesIndex = datasets.creatures.map(({ id, name, en, cat, icon, desc, region, habitat, time,
    weather, season, creatureDisplayNumber, inHomepageCodex, codexStarScores }) => ({
    id, name, en, cat, icon, desc, region, habitat, time, weather, season, creatureDisplayNumber, inHomepageCodex, codexStarScores,
  }));
  datasets.neighborsIndex = datasets.neighbors.map(({ npcId, name, en, avatar, birthday, encounterArea, encounterIsland, prefs, giftSource, letterCount }) =>
    ({ npcId, name, en, avatar, birthday, encounterArea, encounterIsland, prefs, giftSource, letterCount }));
  datasets.cookingCalculator = buildCookingCalculator(datasets.cooking, datasets.cookingValue);
  const files = {};
  const contents = new Map();
  const emit = (name, value) => {
    contents.set(name, JSON.stringify(value));
    return name;
  };
  for (const { slug, key } of fieldGuides) {
    const filename = `field/${slug}.json`;
    const guide = JSON.parse(inputs.get(filename));
    files[key] = emit(filename, guide);
  }
  // 换季清单专题已下线；季节数据仍随包发布，供图鉴奖励与首页摘要使用。
  // 本地构建从 public/data 读取，KV 管道则直接传入 model.fieldSeason。
  const seasonInput = inputs.get('field/season.json');
  const seasonGuide = seasonInput ? JSON.parse(seasonInput) : model.fieldSeason;
  if (!seasonGuide) throw new Error('缺少季节数据 field/season.json');
  files.fieldSeason = emit('field/season.json', seasonGuide);
  {
    const { calendar, creatures, leaving } = seasonGuide;
    const regular = new Set(creatures.filter(row => !row.s1).map(row => row.id));
    datasets.home.seasonPreview = {
      calendar, leaving: Object.fromEntries(Object.entries(leaving).map(([season, ids]) =>
        [season, ids.filter(id => regular.has(id))])),
    };
  }
  for (const [key, data] of Object.entries(datasets)) {
    const filename = `${({ cultivation: "gardening/cultivation", cookingValue: "guides/cooking-value", decoration: "guides/decoration" })[key] ?? key.replace(/[A-Z]/g, letter => "-" + letter.toLowerCase())}.json`;
    files[key] = emit(filename, data);
  }
  for (const [kind, { sets, items, prices }] of [["furniture", furniture], ["appearance", appearance]]) {
    const outside = new Set(items.filter(item => !item.inHomepageCodex).map(item => item.id));
    files[kind + "Sets"] = emit(`${kind}-sets.json`, sets.map(set => ({
      ...set, outsideCount: set.members.filter(({ id }) => outside.has(id)).length,
    })));
    files[kind + "Index"] = emit(`${kind}-index.json`,
      items.map(({ id, name, en, icon, tag, tag2, category, catalogCategory, group, source, craftable, setId, setName,
        decorQualityRank, inHomepageCodex, catalogRank, filterValues, propertyTags, acquire, acquirePending, daily, shopTitle, mats }, i) =>
        ({ id, name, en, icon, tag, tag2, category, catalogCategory, group, source, craftable, setId, setName,
          decorQualityRank, inHomepageCodex, catalogRank, filterValues, propertyTags, acquire, acquirePending, daily, shopTitle,
          price: prices?.[id],
          mats: !craftable ? undefined : prices ? mats?.map(mat => ({ ...mat, price: prices[mat.id] })) : mats,
          chunk: Math.floor(i / chunkSize) })));
    files[kind + "Chunks"] = [];
    for (let offset = 0; offset < items.length; offset += chunkSize) {
      const name = `${kind}-chunk-${offset / chunkSize}.json`;
      files[kind + "Chunks"].push(emit(name, items.slice(offset, offset + chunkSize)));
    }
  }
  return { files, contents };
}

function pruneVersions(versions, hash, keepPrevious) {
  const old = readdirSync(versions, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && /^[a-f0-9]{10}$/.test(entry.name) && entry.name !== hash)
    .map(({ name }) => ({ name, time: statSync(join(versions, name)).mtimeMs }))
    .sort((a, b) => b.time - a.time || a.name.localeCompare(b.name));
  // 增量构建只保留不含已下线票券数据的历史版本，避免旧索引仍能从发布目录读取。
  for (const { name } of old) {
    const home = join(versions, name, "home.json");
    if (keepPrevious && !(existsSync(home) && Object.hasOwn(JSON.parse(readFileSync(home, "utf8")), "codes"))) {
      keepPrevious--;
      continue;
    }
    rmSync(join(versions, name), { recursive: true });
  }
}

export async function buildWikiData(out = defaultOut, keepPrevious = 1, { versionOnly = false, onVersion } = {}) {
  const output = resolve(out);
  if (output === resolve(source)) throw new Error("--out 不能指向 public/data");
  if (!Number.isSafeInteger(keepPrevious) || keepPrevious < 0) throw new Error("--keep-previous 必须是非负整数");
  for (const file of sourceOnlyFiles) {
    if (file.startsWith("data/") && existsSync(join(output, file.slice(5)))) {
      throw new Error(`数据输出目录中存在仅供构建读取的文件：${file}`);
    }
  }
  return writeVersion({ ...localVersion(!!onVersion), onVersion, output, keepPrevious, versionOnly });
}

export function localVersion(keepPrior = false) {
  const inputFiles = readdirSync(source, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith(".json"))
    .map(({ parentPath, name }) => join(parentPath, name)).sort();
  const inputs = new Map(inputFiles.map(path => [relative(source, path).split(sep).join("/"), readFileSync(path)]));
  const model = buildVersionedModel(JSON.parse(inputs.get("starsea-map.json")));
  const { files, contents } = emitVersioned(model, inputs);
  // Reconstruct previously published hashes only for the offline mini-program build.
  const priorContents = keepPrior ? new Map(contents) : undefined;
  finalizeVersioned(model, inputs, files, contents);
  return { model, inputs, files, contents, priorContents };
}

export function finalizeVersioned(model, inputs, files, contents) {
  const { pools } = JSON.parse(inputs.get('field/voyage.json'));
  for (const kind of ['furniture', 'appearance']) {
    const exchange = new Map();
    for (const pool of pools.filter(pool => pool.kind === kind)) {
      if (exchange.has(pool.setId)) throw new Error(`重复的套装兑换池 ${kind}/${pool.setId}`);
      exchange.set(pool.setId, pool.poolId);
    }
    const name = files[kind + 'Sets'];
    const sets = JSON.parse(contents.get(name));
    contents.set(name, JSON.stringify(sets.map(({ id, name, en, icon, iconBig, desc, source,
      frames, outsideCount, decorQualityRank, members }) => ({
      id, name, en, icon, iconBig, desc, source, frames, outsideCount, decorQualityRank,
      exchangePoolId: exchange.get(id),
      members: members.map(({ id, name, en, icon, source }) => ({ id, name, en, icon, source })),
    }))));
  }
  for (const [key, project] of [['creatures', compactCreatures], ['neighbors', compactNeighbors]]) {
    const rows = project(model[key]);
    contents.set(files[key], JSON.stringify(rows));
    const index = files[key + 'Index'];
    const summary = JSON.parse(contents.get(index));
    contents.set(index, JSON.stringify(rows.map((row, i) => Object.fromEntries(
      Object.keys(summary[i]).map(field => [field, row[field]])))));
  }
  files.cookingIndex = 'cooking-index.json';
  contents.set(files.cookingIndex, JSON.stringify(buildRecipeIndex(model.cooking)));
}

async function writeVersion({ model, inputs, files, contents, priorContents, onVersion, output, keepPrevious, versionOnly }) {
  const digest = createHash("sha256");
  digest.update(JSON.stringify({ schemaVersion, files }));
  for (const [name, body] of [...inputs, ...contents]) {
    digest.update(name + "\0").update(body).update("\0");
  }
  const hash = digest.digest("hex").slice(0, 10);
  const meta = load("meta");
  const dataVersion = String(meta.dataVersion?.game?.dataRevision ?? meta.dataset ?? meta.revision);
  const fileHashes = Object.fromEntries(Array.from(contents, ([name, body]) =>
    [name, createHash("sha256").update(body).digest("hex")]));
  const manifest = { schemaVersion, dataVersion, hash, basePath: `/data/v/${hash}`, files, fileHashes, homeSeason: true, cookingSplitPrices: true };
  onVersion?.({ manifest, inputs, contents, priorContents });
  const versions = join(output, "v");
  const versionDir = join(versions, hash);
  mkdirSync(versions, { recursive: true });
  if (!existsSync(versionDir)) {
    const pending = mkdtempSync(join(versions, ".build-"));
    try {
      for (const [name, body] of contents) {
        const target = join(pending, name);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, body);
      }
      renameSync(pending, versionDir);
    } finally {
      rmSync(pending, { recursive: true, force: true });
    }
  }
  utimesSync(versionDir, new Date(), new Date());

  if (!versionOnly) {
    for (const file of publishedDataFiles) writeFileSync(join(output, file), inputs.get(file));
    const renamed = pngRenames(existsSync(assets) ? readdirSync(assets, { recursive: true, withFileTypes: true })
      .filter(entry => entry.isFile())
      .map(({ parentPath, name }) => "assets/" + relative(assets, join(parentPath, name)).split(sep).join("/")) : []);
    writeFileSync(join(output, "search-index.json"), rewritePngUrls(await siteSearchIndex().text(), renamed));
    rmSync(join(output, "search-additions.json"), { force: true });
    mkdirSync(join(output, "market"), { recursive: true });
    writeFileSync(join(output, "market/catalog.json"), rewritePngUrls(await marketCatalog().text(), renamed));
  }
  const pending = join(output, `.manifest-${randomUUID()}.tmp`);
  writeFileSync(pending, JSON.stringify(manifest, null, 2) + "\n");
  renameSync(pending, join(output, "manifest.json"));
  pruneVersions(versions, hash, keepPrevious);
  console.log(`Wiki 数据 ${dataVersion} / ${hash}，${contents.size} 个版本文件，${model.searchIndex.length} 条索引`);
  return manifest;
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { out: { type: "string" }, "keep-previous": { type: "string", default: "1" } },
  });
  await buildWikiData(values.out, Number(values["keep-previous"]));
}
