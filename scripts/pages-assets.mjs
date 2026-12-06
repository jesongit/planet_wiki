import { existsSync } from "node:fs";
import { appendFile, readFile, readdir, stat, unlink, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

// 这些数据供 Astro 或本地工具读取，不作为公开接口发布。
const sourceOnlyFiles = new Set([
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
const textOutput = /\.(?:html?|[cm]?js|css|jsonl?|xml|svg|txt|webmanifest)$/i;
const images = /\.(?:png|jpe?g|webp|avif|gif|svg|ico)$/i;
const formerPngUrl = /\bassets\/[\w%./-]+\.png(?![\w./-])/gi;
const pagesFileLimit = 20_000;
const kib = 1024;
const mib = kib ** 2;
const pagesFileSizeLimit = 25 * mib;
const imageSizeLimit = 512 * kib;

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
        const files = (await readdir(output, { recursive: true, withFileTypes: true }))
          .filter(entry => entry.isFile())
          .map(entry => relative(output, join(entry.parentPath, entry.name)).split(sep).join("/"));
        const published = [];
        const renamedImages = new Map();
        for (const file of files) {
          if (sourceOnlyFiles.has(file)) {
            await unlink(join(output, file));
          } else {
            published.push(file);
            if (file.endsWith(".png.webp")) renamedImages.set(file.slice(0, -5), file);
          }
        }

        // .png.webp 在提交前已转码。沿用数据中的原始标识，并保留旧链接的跳转。
        if (renamedImages.size) {
          const paths = new Set(published);
          for (const [original, optimized] of renamedImages) {
            if (paths.has(original)) throw new Error(`Publish only one image version: ${original} or ${optimized}.`);
          }
          for (const file of published) {
            if (!textOutput.test(file)) continue;
            const path = join(output, file);
            const content = await readFile(path, "utf8");
            const rewritten = content.replace(formerPngUrl, url => renamedImages.get(url) ?? url);
            if (rewritten !== content) await writeFile(path, rewritten);
          }
          const redirects = [...renamedImages].sort().map(([from, to]) => `/${from} /${to} 302`);
          await appendFile(join(output, "_redirects"), `\n${redirects.join("\n")}\n`);
          if (!published.includes("_redirects")) published.push("_redirects");
        }

        let imageCount = 0;
        let largestImage = 0;
        let largest = { file: "", size: 0 };
        for (const file of published) {
          const { size } = await stat(join(output, file));
          if (images.test(file)) {
            if (size > imageSizeLimit) throw new Error(`Pages image exceeds 512 KiB: ${file} (${Math.ceil(size / kib)} KiB). Compress locally before committing.`);
            imageCount++;
            largestImage = Math.max(largestImage, size);
          }
          if (size > largest.size) largest = { file, size };
        }

        const count = published.length;
        const summary = `${count}/${pagesFileLimit.toLocaleString("en-US")} files, largest ${largest.file} (${(largest.size / mib).toFixed(2)} MiB / 25 MiB)`;
        if (count > pagesFileLimit || largest.size > pagesFileSizeLimit) {
          throw new Error(`Cloudflare Pages output exceeds deployment limits (${summary}).`);
        }
        logger.info(`Checked ${imageCount} precompressed images, largest ${(largestImage / kib).toFixed(1)} KiB / 512 KiB.`);
        logger.info(`Cloudflare Pages output validated (${summary}).`);
      },
    },
  };
}
