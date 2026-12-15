import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import optimized from "../src/lib/optimized-assets.json" with { type: "json" };
import { checkPagesLimits, outputFiles, pngRedirects, pngRenames, sourceOnlyFiles } from "./pages-assets.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const astro = join(root, "apps/uni/dist/static-astro");
const h5 = join(root, "dist-h5");
const miniProgram = join(root, "dist-mp-weixin");
const imagePath = /\bassets\/[\w%./-]+\.(?:png|jpe?g|webp|avif|gif|svg|ico)(?![\w./-])/gi;
const mib = 1024 ** 2;

function trackedAssets() {
  const data = execFileSync("git", ["ls-files", "-t", "-z", "--", "public/assets"], { cwd: root, encoding: "utf8" });
  return new Map(data.split("\0").filter(Boolean).map(entry => [entry.slice("H public/".length), entry[0] === "S"]));
}

export function privateOutputFiles(files) {
  return files.filter(file => {
    if (sourceOnlyFiles.has(file) || file.startsWith('data/field/')) return true;
    const match = /^data\/v\/[a-f\d]{10}\/(.+)$/.exec(file);
    return match && match[1] !== "shop.json" && sourceOnlyFiles.has("data/" + match[1]);
  });
}

export async function auditDataImages(output, files = undefined, tracked = trackedAssets(), { includeHtml = false } = {}) {
  const optimizedPaths = new Set([
    ...Object.keys(optimized.images), ...Object.values(optimized.images),
    ...Object.entries(optimized.covers).flatMap(([path, { full, small }]) => [path, full, small]),
  ]);
  const refs = new Map();
  const clientPaths = new Set();
  const published = new Set(files ?? await outputFiles(output));
  const hasImage = asset => published.has(asset) || tracked.has(asset);
  for (const file of published) {
    const isData = file.startsWith("data/") && file.endsWith(".json");
    if (!isData && !(includeHtml && file.endsWith(".html"))) continue;
    const content = await readFile(join(output, file), "utf8");
    for (const [asset] of content.matchAll(imagePath)) {
      // 旧数据同时保留了原包纹理标识（path/container）和浏览器使用的 url。
      if (/^assets\/moleres\//i.test(asset)) clientPaths.add(asset);
      else if (!refs.has(asset)) refs.set(asset, file);
    }
  }
  const missing = [...refs].filter(([asset]) => !hasImage(asset) &&
    !(asset.endsWith(".png") && hasImage(asset + ".webp")) && !optimizedPaths.has("/" + asset));
  return { checked: refs.size, clientPaths, missing };
}

export async function compareDataImages(output, baseline = astro, files, tracked = trackedAssets()) {
  const published = files ?? await outputFiles(output);
  const manifest = "data/manifest.json";
  // Astro 只包含当次构建的数据。保留的旧哈希供缓存清单使用，没有同版 Astro 基线。
  const { hash } = published.includes(manifest) ? JSON.parse(await readFile(join(output, manifest), "utf8")) : {};
  const currentFiles = hash ? published.filter(file => !file.startsWith("data/v/") || file.startsWith(`data/v/${hash}/`)) : published;
  const result = await auditDataImages(output, currentFiles, tracked);
  if (!result.missing.length || ![...tracked.values()].some(Boolean)) {
    return { ...result, newMissing: result.missing };
  }

  // Astro 将部分目录（例如家装设计候选项）内嵌在 HTML 中。
  const { missing } = await auditDataImages(baseline, undefined, tracked, { includeHtml: true });
  const originalPath = path => path.replace(/\.png\.webp$/, ".png");
  const known = new Set(missing.map(([path]) => originalPath(path)));
  const newMissing = result.missing.filter(([path]) => !known.has(originalPath(path)));
  return { ...result, newMissing };
}

export async function verifyH5(output = h5, baseline = astro) {
  const files = await outputFiles(output);
  const published = new Set(files);
  const privateFiles = privateOutputFiles(files);
  if (privateFiles.length) throw new Error(`发布目录含仅供构建读取的文件：\n${privateFiles.join("\n")}`);
  const tracked = trackedAssets();
  const omitted = [...tracked].filter(([path]) => !published.has(path));
  const unpackaged = omitted.filter(([, sparse]) => !sparse).map(([path]) => path);
  if (unpackaged.length) throw new Error(`已检出的图片未被发布：\n${unpackaged.join("\n")}`);

  const redirects = pngRedirects(pngRenames(files));
  if (redirects.length) {
    const rules = new Set((await readFile(join(output, "_redirects"), "utf8")).split(/\r?\n/));
    const missing = redirects.filter(rule => !rules.has(rule));
    if (missing.length) throw new Error(`发布目录缺少 PNG 跳转：\n${missing.join("\n")}`);
  }
  // 完整检出时还会新增 _redirects（若这次构建没有可转写的发布图片）。
  const redirectsEstimate = !published.has("_redirects") && omitted.some(([path]) => path.endsWith(".png.webp")) ? 1 : 0;
  await checkPagesLimits(output, files, omitted.length + redirectsEstimate);
  const { checked, clientPaths, missing, newMissing } = await compareDataImages(output, baseline, files, tracked);
  if (newMissing.length) throw new Error(`检查 ${checked} 个图片引用，新增缺失 ${newMissing.length} 个：\n` +
    newMissing.map(([path, file]) => `${path} (${file})`).join("\n"));
  console.log(`H5 当前版本数据图片：检查 ${checked} 个路径，0 新增断图，${missing.length} 个沿用 Astro 基线；另有 ${clientPaths.size} 个游戏原包纹理标识。`);
}

export async function verifyMiniProgram(output) {
  const app = JSON.parse(await readFile(join(output, "app.json"), "utf8"));
  const packages = (app.subPackages ?? app.subpackages ?? []).map(({ root }) => ({
    root: root.replace(/\/$/, ""), files: 0, bytes: 0,
  }));
  const main = { root: "主包", files: 0, bytes: 0 };
  const mainFiles = [];
  for (const file of await outputFiles(output)) {
    const target = packages.find(({ root }) => file.startsWith(root + "/")) ?? main;
    const { size } = await stat(join(output, file));
    target.files++;
    target.bytes += size;
    if (target === main) mainFiles.push({ file, size });
  }
  for (const { root, files, bytes } of [main, ...packages]) {
    console.log(`微信小程序 ${root}：${files} 个文件，${bytes} 字节（${(bytes / mib).toFixed(3)} MiB）`);
  }
  const limit = 2 * mib;
  console.log(`微信小程序主包使用率 ${(100 * main.bytes / limit).toFixed(2)}%，剩余 ${((limit - main.bytes) / 1024).toFixed(1)} KiB`);
  if (main.bytes > 1.6 * mib) console.warn("微信小程序主包超过 1.6 MiB，请关注新增资源和分包情况。");
  if (main.bytes > 1.8 * mib) {
    const largest = mainFiles.sort((a, b) => b.size - a.size || a.file.localeCompare(b.file)).slice(0, 5);
    console.warn("主包超过 1.8 MiB，体积最大的文件：\n" + largest.map(({ file, size }) => `${file}  ${(size / 1024).toFixed(1)} KiB`).join("\n"));
  }
  if (main.bytes > limit) throw new Error("微信小程序主包超过 2 MiB");
  for (const pkg of packages) {
    if (pkg.bytes > 2 * mib) throw new Error(`微信小程序分包 ${pkg.root} 超过 2 MiB`);
  }
}

if (import.meta.main) {
  await verifyH5();
  if (existsSync(miniProgram)) await verifyMiniProgram(miniProgram);
}
