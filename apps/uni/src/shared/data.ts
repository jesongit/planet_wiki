import { restoreRecipes } from './recipe-index.ts';
import { openDataCache } from "./data-cache";
import { fetchJson } from "./http";
import { recordPerf } from "./performance";
import { initThumbnails } from "./thumbnails.ts";
import type { SupplementalCatalogKind } from "../../../../src/lib/supplemental-catalogs";

type ChunkKind = "furniture" | "appearance";
export type DataKey = "home" | "searchIndex" | "creatures" | "cooking" | "neighbors" | "gardening"
  | "achievements" | "events" | "world" | "shop" | "furnitureSets" | "furnitureIndex"
  | "appearanceSets" | "appearanceIndex" | "starseaTravel" | "cultivation" | "cookingValue" | "decoration"
  | "consignmentCatalog" | "actions" | "bazaar-shop" | "design-cards" | "loomix-shopping" | SupplementalCatalogKind;

interface Manifest {
  schemaVersion: 1;
  dataVersion: string;
  hash: string;
  basePath: string;
  files: Record<DataKey, string> & Record<`${ChunkKind}Chunks`, string[]> & Partial<Record<"creaturesIndex" | "neighborsIndex" | "cookingCalculator" | "cookingIndex", string>>;
  fileHashes?: Record<string, string>;
  homeSeason?: boolean;
  cookingSplitPrices?: boolean;
  thumbnails?: unknown;
}

// #ifdef MP-WEIXIN
import { inflateSync, strFromU8 } from 'fflate';
// #endif
interface Starter { manifest: Manifest; compatible: string[]; compressed: Record<string, string> }
declare const __WIKI_STARTER__: Starter;
let starter: Starter | undefined;
// #ifdef MP-WEIXIN
if (typeof __WIKI_STARTER__ !== 'undefined') starter = __WIKI_STARTER__;
// #endif

function compatible(m: Manifest) {
  return starter && (m.hash === starter.manifest.hash || starter.compatible.includes(m.hash));
}

// Add only local projections. Downloads and chunk lookups keep the real server path.
function withLocalIndexes(m: Manifest): Manifest {
  if (!starter || !starter.compatible.includes(m.hash)) return m;
  const { creaturesIndex, neighborsIndex, cookingCalculator, cookingIndex } = starter.manifest.files;
  return { ...m, homeSeason: true, files: { ...m.files, creaturesIndex, neighborsIndex, cookingCalculator, cookingIndex } };
}

function bundled(m: Manifest, name: string) {
  // #ifdef MP-WEIXIN
  const compressed = starter?.compressed[name];
  if (compressed && (compatible(m) || (m.fileHashes?.[name] && m.fileHashes[name] === starter?.manifest.fileHashes?.[name]))) {
    try {
      const bytes = new Uint8Array(uni.base64ToArrayBuffer(compressed));
      const value = JSON.parse(strFromU8(inflateSync(bytes)));
      recordPerf('data:bundled', { file: name });
      return value;
    } catch { recordPerf('data:bundle-failed', { file: name }); }
  }
  // #endif
  return undefined;
}

const cache = openDataCache();
const requests = new Map<string, Promise<unknown>>();
const versions = new Map<string, Manifest>();
let latest: Manifest | undefined;
let checking: Promise<Manifest> | undefined;
const names = (manifest: Manifest) => Object.values(manifest.files).flat();

function validManifest(value: unknown): value is Manifest {
  const m = value as Manifest;
  return m?.schemaVersion === 1 && typeof m.dataVersion === "string" && typeof m.hash === "string"
    && /^[a-f0-9]{10}$/.test(m.hash) && m.basePath === `/data/v/${m.hash}` && typeof m.files?.home === "string"
    && Array.isArray(m.files.furnitureChunks) && Array.isArray(m.files.appearanceChunks)
    && Object.entries(m.files).every(([key, value]) => key.endsWith("Chunks") ? Array.isArray(value) : typeof value === "string")
    && names(m).every(name => typeof name === "string" && /^(?:[\w-]+\/)*[\w-]+\.json$/.test(name)
      && (m.fileHashes === undefined || (typeof m.fileHashes?.[name] === "string" && /^[a-f0-9]{64}$/.test(m.fileHashes[name]))));
}

function filename(m: Manifest, name: string) {
  const hash = m.fileHashes?.[name];
  return hash ? `${hash}.json` : `${m.hash}-${encodeURIComponent(name)}`;
}

function once<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = requests.get(key);
  if (hit) {
    recordPerf("data:memory-hit");
    return hit as Promise<T>;
  }
  const request = load().catch(error => {
    requests.delete(key);
    throw error;
  });
  requests.set(key, request);
  return request;
}

async function fetchManifest(query = "") {
  recordPerf("data:manifest-request");
  try {
    const manifest = await fetchJson<Manifest>("/data/manifest.json" + query);
    if (!validManifest(manifest)) throw new Error("图鉴清单无效");
    latest = manifest;
    initThumbnails(manifest);
    return manifest;
  } catch (error) {
    initThumbnails(null);
    recordPerf("data:manifest-failed");
    throw error;
  }
}

function networkType() {
  return new Promise<string>(resolve => uni.getNetworkType({
    success: res => resolve(res.networkType), fail: () => resolve("unknown"),
  })).catch(() => "unknown");
}

// Foreground misses may race the background update. Share the transfer until
// persistence finishes, without keeping the next release in memory afterwards.
const downloads = new Map<string, Promise<{ data: object; saved?: Promise<void> }>>();
function download(m: Manifest, name: string) {
  const path = `${m.basePath}/${name}`;
  const pending = downloads.get(path);
  if (pending) return pending;
  recordPerf("data:request", { file: name });
  const request = fetchJson<unknown>(path).then(data => {
    if (!data || typeof data !== "object") throw new Error("图鉴数据无效");
    return { data, saved: cache?.save(data, filename(m, name)) };
  });
  downloads.set(path, request);
  const done = () => downloads.delete(path);
  void request.then(({ saved }) => saved).then(done, done);
  return request;
}

// Stage replacements in the background and publish the next snapshot for cold start.
function refresh(current: Manifest, query = "") {
  if (checking) return checking;
  checking = fetchManifest(query).finally(() => { checking = undefined; });
  void checking.then(next => stage(current, next)).catch(() => recordPerf("data:refresh-failed"));
  return checking;
}

async function stage(current: Manifest, next: Manifest) {
  if (!cache) return;
  if (current.hash === next.hash && !!current.fileHashes === !!next.fileHashes) {
    // Remember that this build's URLs exist so offline restarts can reuse
    // downloaded details without needing another successful manifest request.
    if (current === starter?.manifest) await cache.save({ current: next });
    return;
  }
  const wifi = await networkType() === "wifi";
  const cached = new Set(names(current).filter(name => cache.has(filename(current, name))));
  const changed = names(next).filter(name => cached.has(name) && !cache.has(filename(next, name)));
  recordPerf("data:update", { changed: changed.length, wifi });
  cache.prefer(names(next).map(name => filename(next, name)));
  if (wifi) {
    for (const name of changed) {
      const key = filename(next, name);
      if (!cache.has(key)) await (await download(next, name)).saved;
    }
  }
  // Keep the previous manifest for offline startup after a metadata-only update.
  await cache.save({ current: next, fallback: !wifi && changed.length ? current : undefined });
  recordPerf("data:updated");
}

export function loadManifest() {
  return once("manifest", async () => {
    if (cache) {
      const stored = await cache.read() as { current?: Manifest; fallback?: Manifest } | undefined;
      if (validManifest(stored?.current)) {
        const fallback = validManifest(stored.fallback) ? stored.fallback : undefined;
        const useFallback = fallback && !cache.has(filename(stored.current, stored.current.files.home))
          && await networkType() === "none";
        const current = useFallback ? fallback : stored.current;
        recordPerf("data:manifest-hit", { fallback: !!useFallback });
        void refresh(current);
        return withLocalIndexes(current);
      }
    }
    if (starter) {
      // First launch can render without a network round trip. A live release
      // still supplies non-bundled files and refreshes the next session.
      void refresh(starter.manifest);
      return starter.manifest;
    }
    const current = await fetchManifest();
    void cache?.save({ current });
    return current;
  });
}

function loadFile<T>(manifest: Manifest, name: string) {
  if (!name) throw new RangeError("未知图鉴数据");
  const key = filename(manifest, name);
  return once<T>(key, async () => {
    const local = bundled(manifest, name);
    if (local !== undefined) return local as T;
    const value = await cache?.read(key);
    if (value && typeof value === "object") {
      recordPerf("data:disk-hit", { file: name });
      return value as T;
    }
    // Old release directories can disappear. Only redirect to provably identical content.
    const source = latest && ((compatible(latest) && compatible(manifest)) ||
      (latest.fileHashes?.[name] && latest.fileHashes[name] === manifest.fileHashes?.[name])) ? latest : manifest;
    return (await download(source, name)).data as T;
  });
}

const groups: Partial<Record<DataKey, string>> = {
  furnitureIndex: "furniture", furnitureSets: "furniture",
  appearanceIndex: "appearance", appearanceSets: "appearance",
  cookingValue: "cooking",
};

// H5 的普通清单 URL 可能仍由旧版 Service Worker 提供。每组每版只强制检查一次。
const rechecked = new Set<string>();
function recoverManifest(group: string, source: Manifest, error: unknown) {
  if (latest && latest.hash !== source.hash) return latest;
  const key = `${group}:${source.hash}`;
  if (checking) {
    rechecked.add(key);
    return checking.catch(() => undefined);
  }
  if (!(error instanceof Error && /^HTTP (404|410)\b/.test(error.message)) || rechecked.has(key)) return;
  rechecked.add(key);
  return refresh(source, cache ? "" : `?expired=${source.hash}`).catch(() => undefined);
}

class CatalogUpdated extends Error {
  constructor() {
    super(starter || cache ? "图鉴已更新，请重新打开小程序后再试" : "图鉴已更新，请重新打开页面或刷新后再试");
  }
}
export function catalogError(error: unknown, fallback: string) {
  return error instanceof CatalogUpdated ? error.message : fallback;
}

// A group can advance only before a caller has seen any of its data. Concurrent
// requests for e.g. sets and index must both honor the first successful result.
async function loadGroup<T>(group: string, select: (m: Manifest) => string, options?: { chunk?: boolean; prefetch?: boolean }): Promise<T> {
  const current = await loadManifest();
  let source = versions.get(group) ?? current;
  if (starter && source === starter.manifest) {
    // Never send a request to a build-only hash. Once a group has been shown,
    // only an equivalent snapshot or an identical file may supply its details.
    const name = select(source);
    const live = latest ?? (!starter.compressed[name] ? await refresh(current) : undefined);
    if (live && !compatible(live)) {
      if (!versions.has(group)) source = live;
      else if (!starter.compressed[name] && live.fileHashes?.[name] !== source.fileHashes?.[name]) {
        throw new CatalogUpdated();
      }
    }
  }
  const name = select(source);
  let data: T;
  try {
    data = await loadFile<T>(source, name);
  } catch (error) {
    const next = await recoverManifest(group, source, error);
    if (!next || next.hash === source.hash) throw error;
    const locked = versions.get(group);
    if (locked === source || (options?.chunk && !locked)) {
      // The old request may have failed before the new manifest arrived.
      if (!source.fileHashes?.[name] || source.fileHashes[name] !== next.fileHashes?.[name]) {
        recordPerf("data:version-locked", { group });
        throw new CatalogUpdated();
      }
    } else {
      source = locked ?? next;
      recordPerf("data:version-fallback", { group });
    }
    data = await loadFile<T>(source, select(source));
  }
  const winner = versions.get(group);
  if (winner && winner !== source) {
    // 回退到新版期间旧版可能先交付。原文件已下线时不能把新版结果交给旧版页面。
    if (winner === current && winner.hash !== source.hash &&
        (!winner.fileHashes?.[name] || winner.fileHashes[name] !== source.fileHashes?.[name])) {
      throw new CatalogUpdated();
    }
    return loadFile<T>(winner, select(winner));
  }
  if (!options?.prefetch) versions.set(group, source);
  return data;
}

// 同一文件只还原一次。预取的旧版索引不能遮住切版后选中的新文件。
const restored = new WeakMap<object, ReturnType<typeof restoreRecipes>>();
export async function loadVersionedData<T>(key: DataKey, options?: { prefetch?: boolean }) {
  if (!options?.prefetch) recordPerf("data:open", { key });
  if (key === 'cooking') {
    const data = await loadGroup<Parameters<typeof restoreRecipes>[0]>(key, m => m.files.cookingIndex ?? m.files.cooking, options);
    if (!restored.has(data)) restored.set(data, restoreRecipes(data));
    return restored.get(data) as T;
  }
  return loadGroup<T>(groups[key] ?? key, m => m.files[key], options);
}

export async function loadListData<T>(key: "creatures" | "neighbors", options?: { prefetch?: boolean }) {
  const index = `${key}Index` as const;
  if (!options?.prefetch) recordPerf("data:open", { key: index });
  return loadGroup<T>(key, m => m.files[index] ?? m.files[key], options);
}

export async function loadMarketCatalog<T>(): Promise<T> {
  if (!starter) return once<T>('market-directory', () => fetchJson<T>('/data/market/catalog.json'));
  return once<T>('market-directory', async () => {
    const manifest = latest ?? await loadManifest();
    return bundled(manifest, 'market/catalog.json') ?? fetchJson<T>('/data/market/catalog.json');
  });
}

export async function loadCookingCalculator<T>(options?: { prefetch?: boolean }) {
  const manifest = versions.get("cooking") ?? await loadManifest();
  // 微信预览或旧缓存可能仍指向仅含收购价的版本。使用包内完整计算表，避免混算两版食材。
  const active = manifest === starter?.manifest ? latest ?? manifest : manifest;
  if (starter?.manifest.cookingSplitPrices && starter.manifest.files.cookingCalculator &&
      (active === starter.manifest || !active.cookingSplitPrices)) {
    return loadFile<T>(starter.manifest, starter.manifest.files.cookingCalculator);
  }
  // 旧清单可能连精简表都没有。只刷新一次，始终使用同一张含成本和收购基价的表。
  if (!active.cookingSplitPrices || !active.files.cookingCalculator) {
    // 导航预取失败后，页面挂载也复用这次检查。计算表的网络失败仍可重试。
    const next = await once("cooking-split-prices", () =>
      fetchJson<Manifest>("/data/manifest.json?cookingSplitPrices=1").catch(() => undefined));
    if (!validManifest(next) || !next.cookingSplitPrices || !next.files.cookingCalculator) return undefined;
    return loadFile<T>(next, next.files.cookingCalculator);
  }
  if (!options?.prefetch) recordPerf("data:open", { key: "cookingCalculator" });
  return loadGroup<T>("cooking", m => m.cookingSplitPrices ? m.files.cookingCalculator ?? "" : "", options);
}

export async function loadChunk<T>(kind: ChunkKind, chunkIndex: number) {
  return loadGroup<T>(kind, manifest => {
    const name = manifest.files[`${kind}Chunks`][chunkIndex];
    if (!name) throw new RangeError(`未知数据分块 ${kind} ${chunkIndex}`);
    return name;
  }, { chunk: true });
}
