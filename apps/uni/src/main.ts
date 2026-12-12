import { createSSRApp } from "vue";
import App from "./App.vue";
// #ifdef H5
import "./styles/design.css";
import "./styles/h5.css";
import './shared/pwa';
import { notFoundPage, onWebNavigate, stage3Routes, toLegacyUrl, webLocation } from "./shared/routes";
import { webEntry } from './shared/web-entry';
import { loadCookingCalculator, loadListData, loadMarketCatalog, loadVersionedData } from './shared/data';
import { consignmentIndex, fetchShopPage, marketList, shopFiltersFromOptions } from './shared/market-api';

onWebNavigate(href => {
  const { pathname: path, hash, searchParams } = new URL(href, location.origin);
  if (path === '/mutual/') {
    const tab = hash.slice(1) || searchParams.get('market-tab');
    if (tab === 'consignments') {
      void loadVersionedData('consignmentCatalog', { prefetch: true }).catch(() => {});
      void consignmentIndex().catch(() => {});
    } else {
      void loadMarketCatalog().catch(() => {});
      const request = tab === 'shop'
        ? fetchShopPage({ ...shopFiltersFromOptions(Object.fromEntries(searchParams)), reuse: true })
        : marketList('crops', false, true);
      void request.catch(() => {});
    }
    return;
  }
  for (const key of webEntry(path)?.keys ?? []) {
    const request = key === 'cookingCalculator' ? loadCookingCalculator()
      : key === 'creaturesIndex' ? loadListData('creatures', { prefetch: true })
      : key === 'neighborsIndex' ? loadListData('neighbors', { prefetch: true })
      : loadVersionedData(key, { prefetch: true });
    // 页面会复用进行中的请求，并负责重试及显示错误。
    void request.catch(() => {});
  }
});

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
