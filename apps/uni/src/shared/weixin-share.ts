import { ASSET_BASE, DATA_BASE } from "../config/env.ts";
import { releaseImage } from './runtime-release.ts';

const brand = "星布谷星笺";
const cover = `${ASSET_BASE}/assets/pwa/site-logo-512.png`;

interface SharePage {
  path: string;
  title: string;
  query?: Record<string, string | number | undefined>;
  imageUrl?: string;
}

// 不透传页面启动参数，避免分享导入码、个人资料、搜索历史或外部网址。
function publicQuery({ path, query = {} }: SharePage) {
  const pairs: string[] = [];
  function add(key: string, pattern: RegExp) {
    const value = String(query[key] ?? "");
    if (pattern.test(value)) pairs.push(`${key}=${encodeURIComponent(value)}`);
  }
  if (path.startsWith("/pages/mutual/")) add("market-tab", /^(crops|shop|consignments)$/);
  const positiveId = /^[1-9]\d{0,14}$/;
  if (/^\/pages\/(creatures|neighbors)\/index$/.test(path) && positiveId.test(String(query.id)) && !query.season && !query.letters) {
    add('id', positiveId);
    if (path === '/pages/neighbors/index') add('anchor', /^letters$/);
    return pairs.join('&');
  }
  if (path.endsWith("/set-detail") || /^\/pages\/field\/(uses|economy|friends|souvenirs|islets)$/.test(path)) add("id", positiveId);
  if (path === '/pages/field/voyage') add('pool', positiveId);
  if (path === '/pages/guides/appraisal') add('item', positiveId);
  if (path === '/pages/neighbors/index') add('letters', positiveId);
  if (path === '/pages/cooking/index') add('tool', /^cooking$/);
  if (path === '/pages/gardening/flowers') add('tool', /^hair$/);
  if (path === '/pages/guides/decoration') add('tool', /^homes$/);
  if (path === "/pages/catalog/supplemental") add("view", /^(gift-boxes|entertainment|planet-decorations|avatars|titles|building-blueprints|ground-designs)$/);
  if (path === "/pages/gathering/index") {
    add("view", /^all$/);
    if (query.tool === 'uses') {
      pairs.push('tool=uses');
      add('id', positiveId);
    }
  }
  if (/^\/pages\/(creatures|shop|appearance|furniture)\/index$/.test(path)) add("page", /^(all|[1-9]\d{0,4})$/);
  if (path === '/pages/creatures/index') add('now', /^1$/);
  if (path === '/pages/creatures/index' || path === '/pages/field/season') {
    add('season', /^(current|spring|summer|autumn|winter)$/);
    for (const key of ['leaving', 'missing', 's1']) add(key, /^[01]$/);
  }
  if (path === "/pages/appearance/index" || path === "/pages/furniture/index") add("focus", /^[1-9]\d{0,14}$/);
  if (path === "/pages/starsea-travel/index") add("anchor", /^island-\d+$/);
  if (path === "/pages/gardening/cultivation") add("anchor", /^flowers$/);
  if (path === "/pages/world/index") add("anchor", /^tv$/);
  return pairs.join("&");
}

function presentation({ title, imageUrl }: SharePage) {
  // 显式提供封面，避免微信截取当前打开的手账或个人市场面板。
  return {
    title: title && title !== brand ? `${title} · ${brand}` : brand,
    imageUrl: imageUrl && ((imageUrl.startsWith(`${ASSET_BASE}/assets/`) && !/[?#]/.test(imageUrl)) ||
      (imageUrl.startsWith(DATA_BASE) && releaseImage.test(imageUrl.slice(DATA_BASE.length)))) ? imageUrl : cover,
  };
}

export function shareCard(page: SharePage) {
  const query = publicQuery(page);
  return { ...presentation(page), path: page.path + (query ? `?${query}` : "") };
}

// 微信朋友圈固定打开当前页，只接受 query，不能指定其他 path。
export function shareTimeline(page: SharePage) {
  return { ...presentation(page), query: publicQuery(page) };
}
