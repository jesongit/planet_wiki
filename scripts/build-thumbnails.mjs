// 本地 prepare <包路径> 完成缩放和归档。部署只在 H5 构建后 install <包路径>，不重新编码。
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import optimized from "../src/lib/optimized-assets.json" with { type: "json" };
import { checkPagesLimits, outputFiles } from "./pages-assets.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const archive = join(root, "media_archive/local-workspace");
const output = join(root, "dist-h5");
const maxIcons = 128;
const lists = {
  furnitureIndex: [], appearanceIndex: [], avatars: [], "ground-designs": [], actions: [],
  creatures: [], cooking: ["recipes", "otherFoods"], shop: ["products"],
  gardening: ["chains", "crops", "gathering", "flowers"],
  "loomix-shopping": [], "bazaar-shop": [], "gift-boxes": [],
};
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const json = async path => JSON.parse(await readFile(path, "utf8"));
const sharp = createRequire(import.meta.resolve("astro"))("sharp");

async function catalog(dir) {
  const manifest = await json(join(dir, "data/manifest.json"));
  if (!/^[a-f0-9]{10}$/.test(manifest.hash)) throw new Error("无效图鉴版本");
  const paths = new Map();
  for (const [key, fields] of Object.entries(lists)) {
    const file = manifest.files[key];
    if (!file) continue;
    if (!/^[\w-]+\.json$/.test(file)) throw new Error(`无效图鉴文件 ${key}`);
    const data = await json(join(dir, "data/v", manifest.hash, file));
    // 只取列表本身的 icon，不递归采集套装封面、预览图或详情内嵌资源。
    for (const rows of fields.length ? fields.map(field => data[field] ?? []) : [data]) {
      rows.forEach(({ icon }, index) => {
        if (typeof icon !== "string") return;
        const url = "/assets/" + icon.replace(/^\/?(?:assets\/)?/, "");
        const path = optimized.images[url] ?? url;
        if (/^\/assets\/(?:standalone\/\d+\.png|wiki\/optimized\/[a-f0-9]{24}\.webp)$/.test(path)) {
          paths.set(path, Math.min(index, paths.get(path) ?? Infinity));
        }
      });
    }
  }
  return { manifest, paths };
}

export async function prepareThumbnails(dir, pack, archiveAssets = join(archive, "public/assets")) {
  const { paths } = await catalog(dir);
  const published = new Set(await outputFiles(dir));
  const candidates = [];
  for (const [path, index] of paths) {
    if (!published.has(path.slice(1))) continue;
    const source = await readFile(join(dir, path));
    if (source.length < 16 * 1024 || source.length > 512 * 1024) continue;
    const image = sharp(source);
    const { width, height, pages } = await image.metadata();
    if (Math.max(width, height) < 256 || pages > 1) continue;
    const bytes = await image.resize(128, 128, { fit: "inside" }).webp({ quality: 85, alphaQuality: 100 }).toBuffer();
    if (bytes.length * 2 < source.length) {
      const saved = source.length - bytes.length;
      candidates.push({ path, source: digest(source), bytes, saved, score: index < 48 ? saved * 2 : saved });
    }
  }
  const selected = candidates.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path)).slice(0, maxIcons);
  if (!selected.length) throw new Error("无可预制的高收益图标");
  const originals = await mkdtemp(join(archiveAssets, "thumbs-"));
  const prepared = await mkdtemp(join(tmpdir(), "thumbs-"));
  try {
    const names = selected.map((_, i) => `${i}.webp`);
    for (const [i, entry] of selected.entries()) await writeFile(join(originals, names[i]), entry.bytes);
    execFileSync(process.execPath, [join(archive, "scripts/pages-images.mjs"), "--source-dir", originals,
      "--output-dir", prepared, "--write", ...names], { stdio: "inherit" });
    const records = [];
    for (const [i, { path, source }] of selected.entries()) {
      records.push({ path, source, webp: await readFile(join(prepared, names[i]), "base64") });
    }
    await writeFile(pack, JSON.stringify(records), { flag: "wx" });
    console.log(`预制 ${records.length} 个图标，合计节省 ${selected.reduce((n, item) => n + item.saved, 0)} 字节`);
  } finally {
    await rm(originals, { recursive: true, force: true });
    await rm(prepared, { recursive: true, force: true });
  }
}

export async function installThumbnails(dir, pack, reservedFiles = 0) {
  const { manifest, paths } = await catalog(dir);
  if (manifest.thumbnails) throw new Error("请在新的 H5 构建输出上安装");
  const entries = await json(pack);
  if (!Array.isArray(entries) || !entries.length || entries.length > maxIcons) throw new Error("无效缩略图包");
  const files = await outputFiles(dir);
  const budget = Math.min(maxIcons, 20_000 - files.length - reservedFiles);
  const icons = {};
  const images = new Map();
  for (const { path, source, webp } of entries) {
    if (images.size >= budget) break;
    // 图鉴换版后只沿用原图内容未变的条目。
    if (!paths.has(path) || !files.includes(path.slice(1)) || digest(await readFile(join(dir, path))) !== source) continue;
    const bytes = Buffer.from(webp, "base64");
    const { width, height, format, pages } = await sharp(bytes).metadata();
    if (format !== "webp" || pages > 1 || Math.max(width, height) !== 128 || bytes.length > 512 * 1024) {
      throw new Error(`无效缩略图 ${path}`);
    }
    const id = digest(bytes).slice(0, 24);
    // 清单仅传数字 ID 或 24 位摘要，不重复传输路径前缀。
    const key = path.replace("/assets/standalone/", "s").replace("/assets/wiki/optimized/", "o").replace(/\.(png|webp)$/, "");
    icons[key] = id;
    images.set(id, bytes);
  }
  if (images.size) {
    const target = join(dir, "thumbnails");
    await mkdir(target);
    for (const [id, bytes] of images) await writeFile(join(target, `${id}.webp`), bytes, { flag: "wx" });
    manifest.thumbnails = { hash: manifest.hash, icons };
    const path = join(dir, "data/manifest.json");
    await writeFile(path + ".tmp", JSON.stringify(manifest), { flag: "wx" });
    await rename(path + ".tmp", path);
  }
  console.log(`安装 ${images.size} 个缩略图，命中 ${Object.keys(icons).length}/${entries.length} 个图标`);
  await checkPagesLimits(dir, await outputFiles(dir));
}

// Node 22.18 之前尚无 import.meta.main。
if (import.meta.main ?? (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { astro: { type: "boolean" } } });
  const [action, pack] = positionals;
  if (!pack || positionals.length !== 2 || !["prepare", "install"].includes(action)) {
    throw new Error("node scripts/build-thumbnails.mjs prepare|install <预制包路径> [--astro]");
  }
  const dir = values.astro ? join(root, "dist") : output;
  await (action === "prepare" ? prepareThumbnails : installThumbnails)(dir, resolve(pack));
}
