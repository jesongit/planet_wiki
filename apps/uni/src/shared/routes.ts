import { fieldGuides } from "../../../../src/lib/field-guides.ts";
import { supplementalCatalogs } from "../../../../src/lib/supplemental-catalogs.ts";
import { starseaListPath, starseaMapPath } from "../../../../src/lib/starsea-travel.ts";

// #ifndef H5
import { openMiniPage } from "./mini-navigation.ts";
// #endif

export const homePage = "/pages/index/index";
export const notFoundPage = "/pages/errors/not-found";
export { legacyOrigin } from "../config/env.ts";

interface Route {
  web: string;
  uni: string;
  param?: "id" | "page";
  view?: string;
  incomingOnly?: true;
}

export const stage3Routes: Route[] = [
  { web: "/", uni: homePage },
  { web: "/about/", uni: "/pages/about/index" },
  { web: "/404.html", uni: notFoundPage },
  ...["creatures", "shop"].map(kind => ({ web: `/${kind}/page/:page/`, uni: `/pages/${kind}/index`, param: "page" as const })),
  ...["creatures", "neighbors"].flatMap(kind => [
    { web: `/${kind}/`, uni: `/pages/${kind}/index` },
    { web: `/${kind}/:id/`, uni: `/pages/${kind}/index`, param: "id" as const, incomingOnly: true as const },
  ]),
  ...["furniture", "appearance"].flatMap(kind => [
    { web: `/${kind}/page/:page/`, uni: `/pages/${kind}/index`, param: "page" as const },
    { web: `/${kind}/`, uni: `/pages/${kind}/index` },
    { web: `/${kind}/sets/`, uni: `/pages/${kind}/sets` },
    { web: `/${kind}/sets/:id/`, uni: `/pages/${kind}/set-detail`, param: "id" as const },
  ]),
  { web: "/gardening/", uni: "/pages/gardening/index" },
  { web: "/gardening/crops/", uni: "/pages/gardening/crops" },
  { web: "/gardening/flowers/", uni: "/pages/gardening/flowers" },
  { web: "/gardening/flowers/crossbreeding/", uni: "/pages/gardening/crossbreeding" },
  { web: "/gardening/chains/", uni: "/pages/gardening/chains" },
  { web: "/gathering/all/", uni: "/pages/gathering/index", view: "all" },
  { web: "/gathering/", uni: "/pages/gathering/index" },
  { web: "/achievements/", uni: "/pages/achievements/index" },
  { web: "/world/", uni: "/pages/world/index" },
  { web: "/cooking/", uni: "/pages/cooking/index" },
  { web: "/mutual/", uni: "/pages/mutual/index" },
  { web: "/guides/cooking-value/", uni: "/pages/cooking/index", incomingOnly: true },
  { web: "/guides/", uni: "/pages/field/index" },
  ...fieldGuides.map(({ slug, href }) => ({ web: href, uni: `/pages/field/${slug}` })),
  { web: "/guides/appraisal/", uni: "/pages/guides/appraisal" },
  { web: "/guides/decoration/", uni: "/pages/guides/decoration" },
  { web: starseaMapPath, uni: "/pages/starsea-travel/index" },
  { web: starseaListPath, uni: "/pages/starsea-travel/islands" },
  { web: "/gardening/cultivation/", uni: "/pages/gardening/cultivation" },
  { web: "/actions/", uni: "/pages/actions/index" },
  { web: "/design-cards/", uni: "/pages/design-cards/index" },
  { web: "/bazaar-shop/", uni: "/pages/bazaar-shop/index" },
  { web: "/loomix-shopping/", uni: "/pages/loomix-shopping/index" },
  ...supplementalCatalogs.map(({ kind }) => ({ web: `/${kind}/`, uni: "/pages/catalog/supplemental", view: kind })),
  { web: "/shop/", uni: "/pages/shop/index" },
  { web: "/mutual/crops/", uni: "/pages/mutual/crops" },
  { web: "/mutual/shop/", uni: "/pages/mutual/shop" },
  { web: "/creatures/weather/", uni: "/pages/creatures/index", incomingOnly: true },
];

const routeTable = stage3Routes;
const paramPattern = { id: "[0-9]+", page: "[0-9]+|all" };

export const creatureIndexPage = "/pages/creatures/index";
export const creatureIndexUrl = "/creatures/";
export const creatureDetailUrl = (id: string | number) => `/creatures/?id=${id}`;
export const creaturePage = (id: string | number) => `${creatureIndexPage}?id=${id}`;

export function splitHref(href: string) {
  const hashAt = href.indexOf("#");
  const hash = hashAt < 0 ? "" : href.slice(hashAt);
  const address = hash ? href.slice(0, hashAt) : href;
  const queryAt = address.indexOf("?");
  return {
    path: queryAt < 0 ? address : address.slice(0, queryAt),
    pairs: queryAt < 0 ? [] : address.slice(queryAt + 1).split("&").filter(Boolean),
    hash,
  };
}

function decode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function queryPair(pair: string): [string, string] {
  pair = pair.replace(/\+/g, " ");
  const pos = pair.indexOf("=");
  return pos < 0 ? [decode(pair), ""] : [decode(pair.slice(0, pos)), decode(pair.slice(pos + 1))];
}

export function webLocation(href: string) {
  const { path, pairs, hash } = splitHref(href);
  const query: Record<string, string[]> = Object.create(null);
  for (const pair of pairs) {
    const [key, value] = queryPair(pair);
    (query[key] ??= []).push(value);
  }
  return { path, query, hash };
}

function joinHref(path: string, pairs: string[], hash: string) {
  return path + (pairs.length ? "?" + pairs.join("&") : "") + hash;
}

export function resolveLegacyPath(href: string) {
  const { path, pairs, hash } = splitHref(href);
  const normalized = path.replace(/\/$/, "") || "/";
  for (const { web, uni, param, view } of routeTable) {
    const pattern = web.replace(/\/$/, "") || "/";
    if (!param && pattern === normalized) {
      return joinHref(uni, view ? [`view=${view}`, ...pairs.filter(pair => queryPair(pair)[0] !== "view")] : pairs, hash);
    }
    if (!param) continue;
    const value = new RegExp(`^${pattern.replace(":" + param, `(${paramPattern[param]})`)}$`).exec(normalized)?.[1];
    if (value) return joinHref(uni, [`${param}=${value}`, ...pairs.filter(pair => queryPair(pair)[0] !== param)], hash);
  }
}

export function toLegacyUrl(uniPath: string) {
  const { path, pairs, hash } = splitHref(uniPath);
  for (const { web, uni, param, view, incomingOnly } of routeTable) {
    if (path !== uni || incomingOnly) continue;
    if (view) {
      if (pairs.map(queryPair).find(([key]) => key === "view")?.[1] === view) {
        return joinHref(web, pairs.filter(pair => queryPair(pair)[0] !== "view"), hash);
      }
      continue;
    }
    if (!param) return joinHref(web, pairs, hash);
    const value = pairs.map(queryPair).find(([key]) => key === param)?.[1];
    if (value && new RegExp(`^(?:${paramPattern[param]})$`).test(value)) {
      return joinHref(web.replace(":" + param, value), pairs.filter(pair => queryPair(pair)[0] !== param), hash);
    }
  }
}

export function pageOptions(options?: Record<string, string | undefined>) {
  // #ifdef H5
  const { pathname, search, hash } = window.location;
  const { pairs } = splitHref(resolveLegacyPath(pathname + search + hash) ?? pathname + search + hash);
  const params = { ...options, ...Object.fromEntries(pairs.map(queryPair)) };
  return { ...params, anchor: hash ? decode(hash.slice(1)) : params.anchor ?? '' };
  // #endif
  // #ifndef H5
  return Object.fromEntries(Object.entries(options ?? {}).map(([key, value]) => [key, value && decode(value)]));
  // #endif
}

export function navigateToLegacy(href: string, menu = false) {
  const url = resolveLegacyPath(href);
  if (url) return navigateToUni(url, menu);
  if (/^https:\/\//.test(href)) return openWeb(href);
  return navigateToUni(notFoundPage);
}

export function navigateToUni(uniPath: string, menu = false) {
  // 兼容已缓存的旧版搜索索引。
  uniPath = uniPath.replace(/^\/pages\/(creatures|neighbors)\/detail\?/, '/pages/$1/index?');
  const legacy = toLegacyUrl(uniPath);
  if (!legacy) return;
  // #ifdef H5
  return pushWebPage(legacy);
  // #endif
  // #ifndef H5
  const { path, pairs, hash } = splitHref(uniPath);
  const query = pairs.map(queryPair);
  if (hash) query.push(["anchor", decode(hash.slice(1))]);
  const url = joinHref(path, query.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`), "");
  return openMiniPage({ path, query: Object.fromEntries(query), url }, menu);
  // #endif
}

// #ifdef H5
let h5PageId = Date.now();
let prepareEntry: ((path: string) => void) | undefined;
export function onWebNavigate(prepare: (path: string) => void) { prepareEntry = prepare; }

function pushWebPage(href: string) {
  prepareEntry?.(href);
  const app = getApp() as {
    $router: {
      push(route: ReturnType<typeof webLocation> & { force: boolean; state: { __id__: number; __type__: string } }): Promise<unknown>;
    };
  };
  return app.$router.push({
    ...webLocation(href),
    force: true,
    // Uni-app 用历史记录中的页面 ID 区分同一组件的多次导航。
    state: { __id__: ++h5PageId, __type__: "navigateTo" },
  });
}
// #endif

function openWeb(url: string) {
  // #ifdef H5
  window.location.assign(url);
  // #endif
  // #ifndef H5
  const path = "/pages/web/index";
  return openMiniPage({ path, query: { url }, url: path + "?url=" + encodeURIComponent(url) });
  // #endif
}
