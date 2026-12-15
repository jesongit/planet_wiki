import { asset } from './assets';
import { firstIconFor } from './first-icons';
import { loadListData, loadVersionedData, type DataKey } from './data';
import { prefetchImages } from './image-cache';
import { thumbnailFor } from './thumbnails';
import { observePerformance, recordPerf } from './performance';

// Store only catalogue names, never individual pages, filters or queries.
const storageKey = 'wiki:recent-catalogs:v1';
const light: DataKey[] = ['loomix-shopping', 'design-cards', 'bazaar-shop', 'gift-boxes', 'actions'];
const catalogs = new Set<DataKey>([...light, 'creatures', 'neighbors', 'furnitureIndex', 'appearanceIndex', 'gardening', 'shop', 'cooking', 'achievements']);
const warmed = new Set<DataKey>();
let history: DataKey[] = [];
let writeTimer: ReturnType<typeof setTimeout> | undefined;

export function trackCatalogs() {
  try {
    const keys = uni.getStorageSync(storageKey);
    if (Array.isArray(keys)) history = keys.filter(key => catalogs.has(key)).slice(0, 4);
  } catch { /* Optional hints only. */ }
  observePerformance(({ name, detail }) => {
    const key = (detail.key === 'creaturesIndex' ? 'creatures' : detail.key === 'neighborsIndex' ? 'neighbors' : detail.key) as DataKey;
    if (name !== 'data:open' || !catalogs.has(key) || history[0] === key) return;
    history = [key, ...history.filter(item => item !== key)].slice(0, 4);
    clearTimeout(writeTimer);
    writeTimer = setTimeout(() => {
      try { uni.setStorage({ key: storageKey, data: history, fail: () => {} }); } catch { /* Storage unavailable. */ }
    }, 500);
  });
}

declare const wx: unknown;
export function preloadPlan(network: string, recent: DataKey[]): DataKey[] {
  if (network === 'wifi') {
    // #ifdef MP-WEIXIN
    // 这些页面在微信分包内自带索引，首页不抢先下载整表。
    if (typeof wx !== 'undefined') recent = recent.filter(key => key !== 'shop' && key !== 'cooking');
    // #endif
    return [...new Set<DataKey>([...recent.filter(key => catalogs.has(key)), 'creatures', 'furnitureIndex'])].slice(0, 2);
  }
  if (network === '4g' || network === '5g') return [recent.find(key => light.includes(key)) ?? light[0]];
  return [];
}

function networkType() {
  return new Promise<string>(resolve => {
    if (!uni.getNetworkType) return resolve('unknown');
    uni.getNetworkType({ success: info => resolve(info.networkType), fail: () => resolve('unknown') });
  });
}

type IconRow = { icon?: string; avatar?: string; materialIcon?: string };
type IconCatalog = {
  products?: IconRow[]; recipes?: IconRow[]; crops?: (IconRow & { variants?: IconRow[] })[];
  flowers?: IconRow[]; gathering?: IconRow[]; chains?: IconRow[];
};

export function iconUrls(data: unknown): string[] {
  if (!data || typeof data !== 'object') return [];
  const catalog = data as IconCatalog;
  // 种植各子页共用数据，优先取各入口首行，避免只预热同一作物的变体。
  const rows: IconRow[] = Array.isArray(data) ? data : catalog.products ?? catalog.recipes ?? [
    ...(catalog.crops ?? []).slice(0, 2).map(crop => crop.variants?.[0] ?? crop),
    ...(catalog.flowers ?? []).slice(0, 2), ...(catalog.gathering ?? []).slice(0, 2), ...(catalog.chains ?? []).slice(0, 2),
  ];
  const urls = new Set<string>();
  for (const row of rows) {
    const icon = row?.materialIcon || row?.icon || row?.avatar;
    if (!icon || typeof icon !== 'string') continue;
    const url = asset(icon);
    if (!firstIconFor(url)) urls.add(thumbnailFor(url));
    if (urls.size === 8) break;
  }
  return [...urls];
}

/** Allow one idle request at a time. Leaving home invalidates all subsequent work. */
export function warmHome() {
  let stopped = false;
  let stopImages: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout>;
  async function next() {
    const network = await networkType();
    if (stopped) return;
    const plan = preloadPlan(network, history);
    const key = plan.find(item => !warmed.has(item));
    if (!key) return;
    warmed.add(key);
    recordPerf('preload:start', { key, network });
    const data = await (key === 'creatures' || key === 'neighbors'
      ? loadListData(key, { prefetch: true }) : loadVersionedData(key, { prefetch: true }));
    if (stopped) return;
    if (network === 'wifi' && key === plan[0] && await networkType() === 'wifi' && !stopped) {
      stopImages = prefetchImages(iconUrls(data));
    }
    if (!stopped && network === 'wifi') schedule();
  }
  function schedule() {
    timer = setTimeout(() => { void next().catch(() => {}); }, 1800);
  }
  schedule();
  return () => { stopped = true; clearTimeout(timer); stopImages?.(); };
}
