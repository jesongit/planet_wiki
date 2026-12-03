import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import { readFileSync } from "node:fs";
import { hasOriginalTitle } from "./src/lib/quest-title.mjs";

const quests = JSON.parse(readFileSync(new URL("./public/data/quests.json", import.meta.url), "utf8"));
const hiddenPaths = new Set(quests.tasks.filter(task => !hasOriginalTitle(task)).map(task => `/quests/${task.id}/`));

export default defineConfig({
  site: "https://xbgd.pid.im",
  output: "static",
  trailingSlash: "always",
  integrations: [sitemap({ filter: url => {
    const { pathname } = new URL(url);
    return !hiddenPaths.has(pathname) && !/^\/(?:furniture|appearance)\/page\/all\/$/.test(pathname);
  } })],
});
