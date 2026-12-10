import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sirv from "sirv";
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

export default defineConfig({
  plugins: [uni(), wikiPublicData()],
  publicDir: false,
  build: {
    outDir: resolve(root, process.env.UNI_PLATFORM === "mp-weixin" ? "dist-mp-weixin" : "dist-h5"),
    emptyOutDir: true,
    terserOptions: { maxWorkers: 2 },
  },
});
