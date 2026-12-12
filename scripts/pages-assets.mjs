import { existsSync } from "node:fs";
import { appendFile, readFile, readdir, stat, unlink, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

// 这些数据供 Astro 或本地工具读取，不作为公开接口发布。
export const sourceOnlyFiles = new Set([
  "assets/wiki/client/client-media.jsonl",
  "assets/wiki/client/client-media-summary.json",
  "data/codex.json",
  "data/cooking-notes.json",
  "data/guide-notes.json",
  "data/guides.json",
  "data/market/crop-prices.json",
  "data/materials.json",
  "data/meta.json",
  "data/other-food-stamina.json",
  "data/quests.json",
  "data/recipe-ingredients.json",
  "data/shop.json",
  "data/weather-routes.json",
]);
export const publishedDataFiles = [
  "achievements.json", "appearance.json", "cooking.json", "creatures.json", "events.json",
  "furniture.json", "gardening.json", "neighbors.json", "world.json",
];
const textOutput = /\.(?:html?|[cm]?js|css|jsonl?|xml|svg|txt|webmanifest)$/i;
const images = /\.(?:png|jpe?g|webp|avif|gif|svg|ico)$/i;
const formerPngUrl = /\bassets\/[\w%./-]+\.png(?![\w./-])/gi;
const pagesFileLimit = 20_000;
const kib = 1024;
const mib = kib ** 2;
const pagesFileSizeLimit = 25 * mib;
const imageSizeLimit = 512 * kib;

export async function outputFiles(output) {
  return (await readdir(output, { recursive: true, withFileTypes: true }))
    .filter(entry => entry.isFile())
    .map(entry => relative(output, join(entry.parentPath, entry.name)).split(sep).join("/"));
}

export function pngRenames(files) {
  const paths = new Set(files);
  const renamed = new Map();
  for (const file of paths) {
    if (!file.endsWith(".png.webp")) continue;
    const original = file.slice(0, -5);
    if (paths.has(original)) throw new Error(`Publish only one image version: ${original} or ${file}.`);
    renamed.set(original, file);
  }
  return renamed;
}

export function pngRedirects(renamed) {
  return [...renamed].sort().map(([from, to]) => `/${from} /${to} 302`);
}

export function rewritePngUrls(content, renamed) {
  return content.replace(formerPngUrl, url => renamed.get(url) ?? url);
}

export async function rewritePngOutput(output, files) {
  const renamed = pngRenames(files);
  if (!renamed.size) return;
  for (const file of files) {
    if (!textOutput.test(file) || file.startsWith("data/v/")) continue;
    const path = join(output, file);
    const content = await readFile(path, "utf8");
    const rewritten = rewritePngUrls(content, renamed);
    if (rewritten !== content) await writeFile(path, rewritten);
  }
  await appendFile(join(output, "_redirects"), `\n${pngRedirects(renamed).join("\n")}\n`);
  if (!files.includes("_redirects")) files.push("_redirects");
}

export async function checkPagesLimits(output, files, missingAssets = 0, logger = console) {
  let imageCount = 0;
  let largestImage = 0;
  let largest = { file: "", size: 0 };
  for (const file of files) {
    const { size } = await stat(join(output, file));
    if (images.test(file)) {
      if (size > imageSizeLimit) throw new Error(`Pages image exceeds 512 KiB: ${file} (${Math.ceil(size / kib)} KiB). Compress locally before committing.`);
      imageCount++;
      largestImage = Math.max(largestImage, size);
    }
    if (size > largest.size) largest = { file, size };
  }
  const count = files.length + missingAssets;
  const estimated = missingAssets ? `（实际 ${files.length}，完整检出 ${count}）` : "";
  const summary = `${count}/${pagesFileLimit.toLocaleString("en-US")} files${estimated}, largest ${largest.file} (${(largest.size / mib).toFixed(2)} MiB / 25 MiB)`;
  if (count > pagesFileLimit || largest.size > pagesFileSizeLimit) {
    throw new Error(`Cloudflare Pages output exceeds deployment limits (${summary}).`);
  }
  logger.info(`Checked ${imageCount} precompressed images, largest ${(largestImage / kib).toFixed(1)} KiB / 512 KiB.`);
  logger.info(`Cloudflare Pages output validated (${summary}).`);
}

export default function pagesAssets() {
  return {
    name: "pages-assets",
    hooks: {
      "astro:server:setup": ({ server }) => {
        server.middlewares.use((request, response, next) => {
          const pathname = new URL(request.url, "http://localhost").pathname;
          if (/^\/assets\/(?:[\w-][\w.-]*\/)*[\w-][\w.-]*\.png$/i.test(pathname)) {
            const webp = `${pathname}.webp`;
            if (existsSync(join(server.config.publicDir, webp.slice(1)))) {
              response.writeHead(302, { Location: webp }).end();
              return;
            }
          }
          next();
        });
      },
      "astro:build:done": async ({ dir, logger }) => {
        const output = fileURLToPath(dir);
        const published = [];
        for (const file of await outputFiles(output)) {
          if (sourceOnlyFiles.has(file)) await unlink(join(output, file));
          else published.push(file);
        }
        await rewritePngOutput(output, published);
        await checkPagesLimits(output, published, 0, logger);
      },
    },
  };
}
