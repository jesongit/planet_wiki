import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectionIndex } from "./scripts/collection-index.mjs";
import sirv from "sirv";
import { weixinElementClasses, weixinStyle } from "./scripts/weixin-style.mjs";
import { defineConfig, type Plugin } from "vite";

const root = fileURLToPath(new URL("../../", import.meta.url));
const { default: uni } = createRequire(import.meta.url)("@dcloudio/vite-plugin-uni") as typeof import("@dcloudio/vite-plugin-uni");

function wikiPublicData(): Plugin {
  return {
    name: "wiki-public-data",
    configureServer(server) {
      const data = resolve(root, "apps/uni/dist/dev-data");
      execFileSync(process.execPath, ["scripts/build-wiki-data.mjs", "--out", data], { cwd: root, stdio: "inherit" });
      server.middlewares.use("/data", sirv(data, { dev: true }));

      const assets = resolve(root, "public/assets");
      if (existsSync(assets)) {
        server.middlewares.use("/assets", (request, response, next) => {
          const path = request.url?.split("?")[0] ?? "";
          if (/^\/(?:[\w-][\w.-]*\/)*[\w-][\w.-]*\.png$/i.test(path)
            && existsSync(resolve(assets, path.slice(1) + ".webp"))) {
            response.writeHead(302, { Location: "/assets" + path + ".webp" }).end();
            return;
          }
          next();
        });
        server.middlewares.use("/assets", sirv(assets, { dev: true }));
      }
    },
  };
}

function fixH5ChunkNames(): Plugin {
  return {
    name: "wiki-h5-chunk-names",
    apply: "build",
    enforce: "post",
    outputOptions(options) {
      const chunkFileNames = options.chunkFileNames;
      if (typeof chunkFileNames !== "function") return;
      // Uni 用 ..- 表示 ../，但浏览器会把以 ..- 开头的导入路径当成包名。
      return {
        ...options,
        chunkFileNames: chunk => chunkFileNames(chunk).replace(/(^|\/)(?:\.\.-)+/g, "$1"),
      };
    },
  };
}

const weixin = process.env.UNI_PLATFORM === "mp-weixin";
export default defineConfig({
  define: {
    __ITEM_COLLECTIONS__: JSON.stringify(collectionIndex(root)),
    ...(weixin && process.env.WIKI_STARTER_FILE ? {
      __WIKI_STARTER__: readFileSync(process.env.WIKI_STARTER_FILE, 'utf8'),
      ...Object.fromEntries(['field', 'neighbors', 'gardening', 'shop', 'cooking', 'gifts'].map(name => [
        `__${name.toUpperCase()}_STARTER__`, readFileSync(resolve(process.env.WIKI_STARTER_FILE!, `../${name}.json`), 'utf8'),
      ])),
    } : {}),
  },
  plugins: [weixin && weixinElementClasses() as Plugin, uni(), wikiPublicData(), !weixin && fixH5ChunkNames()],
  css: weixin ? { postcss: { plugins: [weixinStyle()] } } : undefined,
  publicDir: false,
  server: {
    proxy: {
      // 开发预览只读取公开榜单，禁止把本地发布、登录或互动转发到生产库。
      "^/api/market/(state|crops|shop|consignments)(\\?|$)": {
        target: "https://xbgd.pid.im",
        changeOrigin: true,
        bypass(request) {
          if (request.method !== "GET") return false;
          delete request.headers.cookie;
          delete request.headers.authorization;
        },
      },
    },
  },
  build: {
    outDir: resolve(root, process.env.UNI_PLATFORM === "mp-weixin" ? "dist-mp-weixin" : "dist-h5"),
    emptyOutDir: true,
    // 页面独立样式合计约 34 KiB，随基础样式传输，避免导航再等一轮 CSS 请求。
    ...(process.env.UNI_PLATFORM === 'h5' ? { cssCodeSplit: false } : {}),
    terserOptions: { maxWorkers: 2 },
  },
});
