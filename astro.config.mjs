import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import pagesAssets from "./scripts/pages-assets.mjs";

export default defineConfig({
  site: "https://xbgd.pid.im",
  output: "static",
  trailingSlash: "always",
  integrations: [sitemap({ filter: url => {
    const { pathname } = new URL(url);
    return !/^\/(?:furniture|appearance)\/page\/all\/$/.test(pathname);
  } }), pagesAssets()],
});
