/**
 * 构建期目录 `/data/market/catalog.json` 的读取与索引。
 *
 * - 通过 `env.ASSETS.fetch("/data/market/catalog.json")` 读取（Pages 的静态资源绑定）
 * - 模块级内存缓存，TTL 5 分钟；模块级状态在同一个 isolate 内共享，冷启动时才会重新拉取
 * - 校验用的存在性集合（cropId / itemId）在这里一次性建好
 */
import type { MarketCatalog } from "./types.ts";

export const CATALOG_PATH = "/data/market/catalog.json";
export const CATALOG_TTL_MS = 5 * 60 * 1000;
export const PERSONAL_SHOP_SHELF = "备忘所需";

export function isShareableShopItem({ tabs = [] }: Pick<MarketCatalog["shop"]["items"][number], "tabs">): boolean {
  return !tabs.includes(PERSONAL_SHOP_SHELF) || tabs.some((tab) => tab !== PERSONAL_SHOP_SHELF);
}

/** 目录 + 校验索引 */
export interface CatalogIndex {
  catalog: MarketCatalog;
  cropIds: Set<number>;
  itemIds: Set<number>;
  priceMin: number;
  priceMax: number;
  /** cropId → 作物自己的价格区间；没有可靠区间的不在其中（回退全局） */
  cropRanges: Map<number, { min: number; max: number }>;
}

/** 取某作物实际生效的价格区间：优先作物自身，缺失 / null / 非法时回退全局 */
export function effectivePriceRange(index: CatalogIndex, cropId: number): { min: number; max: number } {
  return index.cropRanges.get(cropId) ?? { min: index.priceMin, max: index.priceMax };
}

export class CatalogError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CatalogError";
  }
}

/** 从目录对象建索引（纯函数，便于单测） */
export function buildCatalogIndex(catalog: MarketCatalog): CatalogIndex {
  const cropIds = new Set<number>();
  const cropRanges = new Map<number, { min: number; max: number }>();
  for (const crop of catalog.crops.crops) {
    cropIds.add(crop.cropId);
    // 只有 min/max 都是合法整数且 0 ≤ min ≤ max 时才采用；否则视为缺失，回退全局
    if (
      typeof crop.priceMin === "number" &&
      typeof crop.priceMax === "number" &&
      Number.isInteger(crop.priceMin) &&
      Number.isInteger(crop.priceMax) &&
      crop.priceMin >= 0 &&
      crop.priceMin <= crop.priceMax
    ) {
      cropRanges.set(crop.cropId, { min: crop.priceMin, max: crop.priceMax });
    }
  }
  const itemIds = new Set<number>();
  for (const item of catalog.shop.items) {
    if (isShareableShopItem(item)) itemIds.add(item.itemId);
  }
  return {
    catalog,
    cropIds,
    itemIds,
    priceMin: catalog.crops.priceMin,
    priceMax: catalog.crops.priceMax,
    cropRanges,
  };
}

/** 粗略校验目录结构，避免构建产物异常时静默放过全部校验 */
export function assertCatalogShape(catalog: unknown): MarketCatalog {
  const c = catalog as Partial<MarketCatalog> | null;
  if (
    !c ||
    typeof c !== "object" ||
    c.version !== 1 ||
    !c.crops ||
    !Array.isArray(c.crops.crops) ||
    !c.shop ||
    !Array.isArray(c.shop.items) ||
    !Number.isInteger(c.crops.priceMin) ||
    !Number.isInteger(c.crops.priceMax) ||
    c.crops.crops.length === 0
  ) {
    throw new CatalogError("目录数据格式不正确");
  }
  return c as MarketCatalog;
}

interface CacheEntry {
  at: number;
  index: CatalogIndex;
}

// 模块级缓存（每个 isolate 一份）
let cache: CacheEntry | null = null;
let inflight: Promise<CatalogIndex> | null = null;

/**
 * 目录读取所需的最小接口：只声明用到的成员，
 * 这样 workers-types 的 Fetcher 与测试里的 mock、DOM 的 Response 都能直接满足。
 */
export interface CatalogMinResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

export interface CatalogFetcher {
  fetch(input: string | URL): Promise<CatalogMinResponse>;
}

/**
 * 取目录索引。`fetcher` 传 `env.ASSETS`；`now` 仅供测试注入。
 * 读取失败时抛 CatalogError，由上层转成 503。
 */
export async function getCatalog(fetcher: CatalogFetcher | undefined, origin: string, now: number = Date.now()): Promise<CatalogIndex> {
  if (cache && now - cache.at < CATALOG_TTL_MS) return cache.index;
  if (inflight) return inflight;
  inflight = (async () => {
    if (!fetcher || typeof fetcher.fetch !== "function") throw new CatalogError("目录服务未配置");
    let res: CatalogMinResponse;
    try {
      // ASSETS.fetch 需要绝对 URL：相对路径在 workerd 里会抛 TypeError
      res = await fetcher.fetch(origin + CATALOG_PATH);
    } catch (err) {
      throw new CatalogError(`目录请求失败：${err instanceof Error ? err.message : String(err)}`);
    }
    if (!res.ok) throw new CatalogError(`目录读取失败（HTTP ${res.status}）`);
    let raw: unknown;
    try {
      raw = await res.json();
    } catch {
      // 例如 Pages 回落了 HTML 404 页
      throw new CatalogError("目录内容不是合法 JSON");
    }
    const index = buildCatalogIndex(assertCatalogShape(raw));
    cache = { at: now, index };
    return index;
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

/** 仅测试用：清空缓存 */
export function resetCatalogCache(): void {
  cache = null;
  inflight = null;
}
