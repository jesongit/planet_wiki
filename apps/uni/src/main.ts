import { createSSRApp } from "vue";
import App from "./App.vue";
// #ifdef H5
import "../../../src/styles/global.css";
import "../../../src/styles/announcement.css";
import "../../../src/styles/home.css";
import "../../../src/styles/planting-layouts.css";
import "../../../src/styles/market-controls.css";
import "../../../src/styles/market-dialog.css";
import "../../../src/styles/market-listings.css";
import "../../../src/styles/share-image.css";
import "./styles/h5.css";
import { notFoundPage, stage3Routes, toLegacyUrl, webLocation } from "./shared/routes";

interface H5Route {
  path: string;
  alias?: string;
  redirect?: (route: { fullPath: string }) => ReturnType<typeof webLocation>;
  meta: { route: string; navigationBar: { style?: string } };
}

function registerLegacyRoutes() {
  const { __uniRoutes: routes } = window as unknown as { __uniRoutes: H5Route[] };
  for (const route of routes) route.meta.navigationBar.style = "custom";
  const generated = new Map(routes.map(route => ["/" + route.meta.route, route]));
  for (const { web, uni, param } of stage3Routes) {
    if (web === "/") continue;
    const original = generated.get(uni)!;
    const path = param === "id" ? web.replace(":id", ":id([0-9]+)") :
      param === "page" ? web.replace(":page", ":page([0-9]+|all)") : web;
    const { alias: _alias, ...record } = original;
    routes.push({ ...record, path });
  }
  const redirect: NonNullable<H5Route["redirect"]> = ({ fullPath }) => webLocation(toLegacyUrl(fullPath) ?? "/404.html");
  for (const path of new Set(stage3Routes.map(entry => entry.uni))) {
    const route = generated.get(path)!;
    if (route.path === "/") {
      delete route.alias;
      routes.push({ ...route, path, redirect });
    } else route.redirect = redirect;
  }
  const notFound = generated.get(notFoundPage)!;
  routes.push({ ...notFound, path: "/:missing(.*)*", redirect: undefined });
}
// #endif

export function createApp() {
  // #ifdef H5
  registerLegacyRoutes();
  // #endif
  return { app: createSSRApp(App) };
}
