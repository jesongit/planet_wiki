import { restoreRecipes } from './recipe-index.ts';
import { openDataCache } from "./data-cache";
import { fetchJson } from "./http";
import { recordPerf } from "./performance";
import { initThumbnails } from "./thumbnails.ts";
import type { FieldKey } from '../../../../src/lib/field-guides';
import type { SupplementalCatalogKind } from "../../../../src/lib/supplemental-catalogs";

type ChunkKind = "furniture" | "appearance";
// fieldSeason 数据仍随包发布（图鉴奖励使用），但不再有独立专题页，故不属 FieldKey。
export type DataKey = FieldKey | "fieldSeason" | "home" | "searchIndex" | "creatures" | "cooking" | "neighbors" | "gardening"
  | "achievements" | "events" | "world" | "shop" | "furnitureSets" | "furnitureIndex"
  | "appearanceSets" | "appearanceIndex" | "starseaTravel" | "cultivation" | "cookingValue" | "decoration"
  | "consignmentCatalog" | "actions" | "bazaar-shop" | "design-cards" | "loomix-shopping" | SupplementalCatalogKind;

import { releaseImages, validRelease, type Release } from './runtime-release.ts';

interface Manifest extends Release {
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
import { inflateSync, strFromU8, strToU8 } from 'fflate';

// 微信没有通用 Web Crypto。仅在内存还原旧动物详情时使用，输入长度小于 2^32 位。
function digestRows(rows: unknown) {
  const input = strToU8(JSON.stringify(rows));
  const bytes = new Uint8Array(Math.ceil((input.length + 9) / 64) * 64);
  bytes.set(input);
  bytes[input.length] = 128;
  const view = new DataView(bytes.buffer);
  view.setUint32(bytes.length - 4, input.length * 8);
  const hash = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
  const k = [
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2,
  ];
  const w = new Uint32Array(64);
  const rot = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let p = 0; p < bytes.length; p += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(p + i * 4);
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15], y = w[i - 2];
      w[i] = w[i - 16] + (rot(x, 7) ^ rot(x, 18) ^ (x >>> 3)) + w[i - 7] + (rot(y, 17) ^ rot(y, 19) ^ (y >>> 10));
    }
    let [a,b,c,d,e,f,g,h] = hash;
    for (let i = 0; i < 64; i++) {
      const t = h + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + k[i] + w[i];
      const u = (rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c));
      h = g; g = f; f = e; e = (d + t) | 0; d = c; c = b; b = a; a = (t + u) | 0;
    }
    hash[0] += a; hash[1] += b; hash[2] += c; hash[3] += d;
    hash[4] += e; hash[5] += f; hash[6] += g; hash[7] += h;
  }
  return Array.from(hash, word => word.toString(16).padStart(8, '0')).join('');
}
// #endif
interface Starter { manifest: Manifest; compatible: string[]; compressed: Record<string, string>; creaturePatch?: { baseHash: string; delta: string } }
declare const __WIKI_STARTER__: Starter;
let starter: Starter | undefined;
// #ifdef MP-WEIXIN
if (typeof __WIKI_STARTER__ !== 'undefined') starter = __WIKI_STARTER__;
// 只补充分包提供的专题，原页工具在主包冷启动时已可读取，不能被分包覆盖。
export function registerFieldData(files: Record<string, string>) {
  if (!starter) return;
  for (const name of Object.keys(files)) {
    if (name.startsWith('field/')) starter.compressed[name] ??= files[name];
  }
}
// 按分包入口注册，不改清单或磁盘缓存，也不覆盖先加载的同名数据。
export function registerCatalogData(files: Record<string, string>) {
  if (!starter) return;
  const { cultivation, shop, cookingIndex, cookingValue } = starter.manifest.files;
  for (const name of [cultivation, shop, cookingIndex, cookingValue, 'gift-recipes.json']) {
    if (name && files[name]) starter.compressed[name] ??= files[name];
  }
}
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
  return m?.schemaVersion === 1 && validRelease(m) && typeof m.dataVersion === "string" && typeof m.hash === "string"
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

async function fetchManifest(query = "", probe = false) {
  recordPerf("data:manifest-request");
  try {
    const manifest = await fetchJson<Manifest>("/data/manifest.json" + query);
    if (!validManifest(manifest)) throw new Error("图鉴清单无效");
    if (!probe && !manifest.releaseBase) {
      latest = manifest;
      initThumbnails(manifest);
    }
    return manifest;
  } catch (error) {
    if (!probe) initThumbnails(null);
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
  checking = fetchManifest(query).then(async next => {
    if (next.releaseBase) {
      await announce(current, next);
      throw new CatalogUpdated();
    }
    return next;
  }).finally(() => { checking = undefined; });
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

let notify: ((activate: () => void) => void) | undefined;
let unavailable: (() => void) | undefined;
let foreground: Promise<boolean | undefined> | undefined;
let announced = 0;

export function startCatalogSession(onUpdate: NonNullable<typeof notify>, onUnavailable: () => void) {
  unavailable = onUnavailable;
  notify = onUpdate;
  void loadManifest().catch(() => {});
}

function newer(current: Manifest, next: Manifest) {
  return (next.releaseSequence ?? 0) > (current.releaseSequence ?? 0);
}

async function announce(current: Manifest, next: Manifest) {
  if (!notify || !newer(current, next)) return false;
  if (next.releaseSequence! <= announced) return true;
  // 切换前确认首页可用。微信 reLaunch 不重建 JS 环境，须同时切换会话清单。
  await loadFile(next, next.files.home);
  if (next.releaseSequence! <= announced) return true;
  announced = next.releaseSequence!;
  notify(() => {
    versions.clear();
    requests.delete("market-directory");
    requests.set("manifest", Promise.resolve(next));
    latest = next;
    initThumbnails(next);
    void cache?.save({ current: next }).catch(() => {});
  });
  return true;
}

// 不把探测到的版本写入正在展示的分组或缩略图。刷新或重启后才整体切换。
export function checkCatalogUpdate() {
  return foreground ??= loadManifest().then(async current => {
    const next = await fetchManifest(`?foreground=${Date.now()}`, true);
    return announce(current, next);
  }).catch(() => { recordPerf('data:refresh-failed'); return undefined; }).finally(() => { foreground = undefined; });
}

// 微信冷启动优先使用线上发布。慢网先显示上次快照或包内资料，迟到的版本验证首页后再切换。
async function startupManifest(local: Manifest) {
  const pending = fetchManifest('', true).catch(() => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const live = await Promise.race([pending, new Promise<undefined>(resolve => {
    timer = setTimeout(() => resolve(undefined), 1600);
  })]);
  clearTimeout(timer);
  if (!live) {
    void pending.then(next => { if (next) void announce(local, next).catch(() => {}); });
    return local;
  }
  if (local.releaseBase && !newer(local, live)) return local;
  if (live.releaseBase) {
    try { await loadFile(live, live.files.home); }
    catch { return local; }
    void cache?.save({ current: live }).catch(() => {});
    return live;
  }
  latest = live;
  initThumbnails(live);
  void stage(local, live).catch(() => recordPerf('data:refresh-failed'));
  return local;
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
        if (notify || current.releaseBase) {
          const active = await startupManifest(current);
          return active.releaseBase ? active : withLocalIndexes(active);
        }
        void refresh(current);
        return withLocalIndexes(current);
      }
    }
    if (starter) {
      if (notify) return startupManifest(starter.manifest);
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
  if (error instanceof CatalogUpdated || (error instanceof Error && /^HTTP (404|410) · \/data\/v\//.test(error.message))) {
    unavailable?.();
  }
  return error instanceof CatalogUpdated ? error.message : fallback;
}

// #ifdef MP-WEIXIN
function restoreCreatureDetails<T>(live: Manifest, local: Starter, patch: NonNullable<Starter['creaturePatch']>) {
  const target = local.manifest;
  const name = target.files.creatures;
  return once<T>(filename(target, name), async () => {
    const rows = await loadFile<Record<string, unknown>[]>(live, name);
    if (!Array.isArray(rows) || digestRows(rows) !== patch.baseHash) throw new CatalogUpdated();
    const delta = JSON.parse(strFromU8(inflateSync(new Uint8Array(uni.base64ToArrayBuffer(patch.delta)))));
    if (!Array.isArray(delta) || delta.length !== rows.length) throw new CatalogUpdated();
    const ids = new Set<number>();
    const restored = rows.map((row, i) => {
      const [id, price, flags] = delta[i];
      if (id !== row.id || ids.has(id) || !Number.isInteger(flags) || flags < 0 || flags > 3) throw new CatalogUpdated();
      ids.add(id);
      // 与 compactCreatures 保持同一字段顺序，且不修改旧缓存中的对象。
      const { creatureDisplayNumber, codexSizeRange, codexHabitat, codexStarScores, codex, ...head } = row;
      return { ...head, fishPrice: price ?? undefined, hasUses: !!(flags & 1), hasAppraisal: (flags & 2) ? true : undefined,
        creatureDisplayNumber, codexSizeRange, codexHabitat, codexStarScores, codex };
    });
    if (digestRows(restored) !== target.fileHashes?.[name]) throw new CatalogUpdated();
    return restored as T;
  });
}
// #endif

// A group can advance only before a caller has seen any of its data. Concurrent
// requests for e.g. sets and index must both honor the first successful result.
async function loadGroup<T>(group: string, select: (m: Manifest) => string, options?: { chunk?: boolean; prefetch?: boolean }): Promise<T> {
  const current = await loadManifest();
  // 发布清单是完整快照。只复用同摘要的包内/磁盘原始字节，所有入口共享一个图片版本。
  if (current.releaseBase) {
    const name = select(current);
    if (!name) throw new CatalogUpdated();
    if (current.planetSchema) return loadFile<T>(current, name);
    const base = current.releaseBase;
    return once(`${base}/${name}`, async () => releaseImages(await loadFile<T>(current, name), base));
  }
  let source = versions.get(group) ?? current;
  let restore: (() => Promise<T>) | undefined;
  // #ifdef MP-WEIXIN
  if (starter && source === starter.manifest && group === 'neighbors' && !versions.has(group) && checking) {
    // 旧版友邻原字段有变。复用启动清单请求，成功后整组使用同一版本，离线仍可用内置列表。
    await checking.catch(() => undefined);
    source = versions.get(group) ?? current;
  }
  if (starter?.creaturePatch && group === 'creatures' && select(starter.manifest) === starter.manifest.files.creatures &&
      (!versions.has(group) || source === starter.manifest)) {
    const local = starter, patch = starter.creaturePatch;
    const live = source === local.manifest ? latest ?? (current !== local.manifest ? current : await refresh(current)) : source;
    const name = local.manifest.files.creatures;
    if (live.files.creatures === name && live.fileHashes?.[name] === patch.baseHash && patch.baseHash !== local.manifest.fileHashes?.[name]) {
      source = local.manifest;
      restore = () => restoreCreatureDetails<T>(live, local, patch);
    } else if (!live.files.fieldSeason && !compatible(live) && live.fileHashes?.[name] !== local.manifest.fileHashes?.[name]) {
      throw new CatalogUpdated();
    }
  }
  // #endif
  if (!restore && starter && source === starter.manifest) {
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
  // 换季预览和鱼名与专题同版。旧清单不能给新版首页提供摘要，也不能用旧哈希请求内置文件。
  // 动物列表仍锁定 creatures 组，详情须与已展示的版本相符。
  if (starter && !versions.has(group) && (group === 'home' || group === 'fieldSeason' ||
      (group === 'creatures' && select(starter.manifest) === starter.manifest.files.creaturesIndex))) {
    if (versions.get('seasonPreview') === starter.manifest || (!source.files.fieldSeason && !latest?.files.fieldSeason)) {
      source = starter.manifest;
      if (!options?.prefetch) versions.set('seasonPreview', source);
    } else if (!source.files.fieldSeason && latest) source = latest;
  }
  // 无专题的旧站没有星屿手账映射。地图、列表和星屿详情整份复用内置旅行表。
  // 同版旧清单的旅行表缺少特产和品质。仅替换已核实的旧表，后续发布继续使用线上数据。
  if (starter && group === 'starseaTravel' && !versions.has(group)
    && ((!source.files.fieldSeason && !latest?.files.fieldSeason)
      || (source.hash === 'c14664573b' && source.dataVersion === starter.manifest.dataVersion && !source.releaseBase))
    && starter.compressed[select(starter.manifest)]) source = starter.manifest;
  // 微信仅对旧清单缺少的独立图鉴回退，不把包内数据挂到旧哈希下。
  // H5 刷新被旧 worker 缓存的清单，网络失败允许在页面中重试。
  const packageCatalog = starter && (group === 'cultivation' || group === 'shop' || group === 'cooking')
    && starter.compressed[select(starter.manifest)];
  if ((group.startsWith('field') || group === 'entertainment' || packageCatalog) && !select(source) && !versions.has(group)) {
    if (latest && select(latest)) source = latest;
    else if (starter && starter.compressed[select(starter.manifest)]) source = starter.manifest;
    else source = await refresh(current, `?expired=${source.hash}`);
    if (!select(source)) throw new CatalogUpdated();
  }
  // 旧 worker 有搜索文件但缺新分类。首次搜索尽量切到新索引，离线保留可用的旧索引。
  // #ifdef H5
  if (!starter && group === 'searchIndex' && !source.files.entertainment && !versions.has(group)) {
    const next = latest?.files.entertainment ? latest : await refresh(current, `?expired=${source.hash}`).catch(() => undefined);
    if (next?.files.entertainment && next.files.searchIndex) source = next;
  }
  // #endif
  const name = select(source);
  let data: T;
  if (restore) data = await restore();
  else try {
    data = await loadFile<T>(source, name);
  } catch (error) {
    let next = await recoverManifest(group, source, error);
    const locked = versions.get(group);
    // 磁盘旧清单可能指向已失效的远端文件。仅在整组尚未展示时回退包内版本。
    if ((!next || next.hash === source.hash || !select(next)) && starter && packageCatalog && !locked) next = starter.manifest;
    if (!next || next.hash === source.hash) throw error;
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

// #ifdef MP-WEIXIN
// 旧站仍提供完整的原有索引。新分类仅追加到内存副本，不回写原索引的磁盘摘要。
type SearchRow = { kind: string; href: string };
const supplemented = new WeakMap<SearchRow[], SearchRow[]>();
function supplementSearch(index: SearchRow[]) {
  if (!starter) return index;
  const hit = supplemented.get(index);
  if (hit) return hit;
  if (index.some(row => row.kind === 'entertainment')) return index;
  const extra: SearchRow[] | undefined = bundled(starter.manifest, 'entertainment-search.json');
  if (!extra) return index;
  const hasPage = index.some(row => row.kind === 'page' && row.href === '/entertainment/');
  const result = index.concat(extra.filter(row => row.kind !== 'page' || !hasPage));
  supplemented.set(index, result);
  return result;
}
// #endif

// 同一文件只还原一次。预取的旧版索引不能遮住切版后选中的新文件。
const restored = new WeakMap<object, ReturnType<typeof restoreRecipes>>();
export async function loadVersionedData<T>(key: DataKey, options?: { prefetch?: boolean }) {
  if (!options?.prefetch) recordPerf("data:open", { key });
  // #ifdef MP-WEIXIN
  if (starter && key === 'searchIndex') {
    const index = await loadGroup<SearchRow[]>(key, m => m.files.searchIndex, options);
    return ((await loadManifest()).releaseBase ? index : supplementSearch(index)) as T;
  }
  // #endif
  if (key === 'cooking') {
    const data = await loadGroup<Parameters<typeof restoreRecipes>[0]>(key, m => {
      const index = m.files.cookingIndex;
      // 旧版兼容清单的精简索引只存在于烹饪分包。友邻未命中时只能下载旧站实际提供的整表。
      const live = m === starter?.manifest ? latest ?? m : m;
      if (!m.releaseBase && starter && index && !starter.compressed[index] && starter.compatible.includes(live.hash)) return m.files.cooking;
      return index ?? m.files.cooking;
    }, options);
    if (!restored.has(data)) restored.set(data, restoreRecipes(data));
    return restored.get(data) as T;
  }
  return loadGroup<T>(groups[key] ?? key, m => m.files[key], options);
}

// 友邻页可独立冷启动。只在菜谱版本一致时使用礼物子集，不能将子集放进全量菜谱缓存。
type RecipeData = ReturnType<typeof restoreRecipes>;
export async function loadGiftRecipe(id: number) {
  // #ifdef MP-WEIXIN
  const name = starter?.manifest.files.cookingIndex;
  if (starter && name && !starter.compressed[name]) {
    const current = await loadManifest();
    const source = versions.get('cooking') ?? (current === starter.manifest ? latest ?? current : current);
    const file = source.files.cookingIndex ?? source.files.cooking;
    if (!source.releaseBase && (!file || compatible(source) || (source.fileHashes?.[file] && source.fileHashes[file] === starter.manifest.fileHashes?.[file]))) {
      const gifts: RecipeData['recipes'] | undefined = bundled(starter.manifest, 'gift-recipes.json');
      const gift = gifts?.find(recipe => recipe.productId === id);
      if (gift) return gift;
    }
  }
  // #endif
  return (await loadVersionedData<RecipeData>('cooking')).recipes.find(recipe => recipe.productId === id);
}

export async function loadListData<T>(key: "creatures" | "neighbors", options?: { prefetch?: boolean }) {
  const index = `${key}Index` as const;
  if (!options?.prefetch) recordPerf("data:open", { key: index });
  return loadGroup<T>(key, m => m.files[index] ?? m.files[key], options);
}

export async function loadMarketCatalog<T>(): Promise<T> {
  return once<T>('market-directory', async () => {
    const current = await loadManifest();
    if (current.releaseBase) {
      const base = current.releaseBase;
      const data = await fetchJson<T>(`${base}/data/market/catalog.json`);
      return current.planetSchema ? data : releaseImages(data, base);
    }
    const manifest = latest ?? current;
    return bundled(manifest, 'market/catalog.json') ?? fetchJson<T>('/data/market/catalog.json');
  });
}

export async function loadCookingCalculator<T>(options?: { prefetch?: boolean }) {
  const manifest = versions.get("cooking") ?? await loadManifest();
  // 微信预览或旧缓存可能仍指向仅含收购价的版本。使用包内完整计算表，避免混算两版食材。
  const active = manifest === starter?.manifest ? latest ?? manifest : manifest;
  if (active.releaseBase && (!active.cookingSplitPrices || !active.files.cookingCalculator)) return undefined;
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
