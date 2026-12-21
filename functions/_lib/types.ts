/**
 * 互助频道后端共用类型。
 *
 * 说明：
 * - 发布身份键见 merge.ts 的 identityKey，每个身份每周期一条记录，再次发布即合并。
 * - 运行时类型（KVNamespace）通过 `import type` 从 `@cloudflare/workers-types` 取，
 *   这是纯类型导入，Node 的类型剥离会直接擦除，因此 `node --test` 无需安装运行时依赖。
 * - 不引用 `cloudflare:workers`，避免 Node 单测环境缺少该模块。
 * - MarketCatalog 的字段以 docs/mutual-market-plan.md §2 为准，不要单方面改动。
 */
import type { D1Database, Fetcher, KVNamespace } from "@cloudflare/workers-types";

/** 构建期生成的物品/作物词表：public/data/market/catalog.json */
export interface MarketCatalog {
  version: 1;
  crops: {
    /** 星系分组：只有数据里确有可靠的星系归属且 ≥ 2 个星系时才输出；否则为空数组 */
    galaxies: { id: string; name: string }[];
    crops: {
      /** 作物 ID = 种子 ID（seedId），菜价条目的键；不关联变体 */
      cropId: number;
      /** 作物名，如「小麦」 */
      name: string;
      /** 普通作物产物图标 */
      icon: string | null;
      iconTier?: import("../../src/lib/catalog-quality.ts").IconTier;
      galaxyId: string | null;
      /** 该作物的价格区间；null（或缺失）时回退到全局 crops.priceMin / priceMax */
      priceMin: number | null;
      priceMax: number | null;
    }[];
    /** 价格上下限（当前固定 1–99） */
    priceMin: number;
    priceMax: number;
  };
  shop: {
    items: { itemId: number; name: string; icon: string | null; qualityRank?: number; price: number | null; tabs: string[] }[];
  };
}

/** 玩家身份（接口字段名，对外输出） */
export interface Publisher {
  nick: string;
  starCode: string;
  uid: string;
}

export interface CropPriceEntry {
  cropId: number;
  price: number;
}

export interface CropPriceEntryWithTime extends CropPriceEntry {
  updatedAt: number;
}

export interface CropPost {
  id: string;
  period: string;
  createdAt: number;
  updatedAt: number;
  profile: Publisher;
  entries: CropPriceEntryWithTime[];
}

export type MarketChannel = "crops" | "shop";

export interface ShopItem {
  itemId: number;
  inside?: boolean;
}

export interface ShopItemWithTime extends ShopItem {
  updatedAt: number;
}

export interface ShopPost {
  id: string;
  period: string;
  createdAt: number;
  updatedAt: number;
  profile: Publisher;
  items: ShopItemWithTime[];
}

export interface ShopPage extends PeriodInfo {
  now: string;
  page: number;
  pageSize: number;
  matchedItems: number;
  itemIds: number[];
  posts: ShopPost[];
  totals: { posts: number; items: number };
}

/** 周期信息：period 为周期键，resetAt 为周期结束时间（ISO 字符串） */
export interface PeriodInfo {
  period: string;
  resetAt: string;
}

/** GET /api/market/state 的响应体 */
export interface MarketState {
  now: string;
  crop: PeriodInfo;
  shop: PeriodInfo;
}

/** 校验错误：对应 `400 { error: { code, message, field? } }` */
export interface ValidationError {
  code: string;
  message: string;
  field?: string;
}

/** Functions 运行环境：KV 和静态资源。 */
export interface MarketEnv {
  ASSETS: Fetcher;
  KV?: KVNamespace;
  DB?: D1Database;
  MARKET_D1_REQUIRED?: string;
  MARKET_KV_TRANSITION?: string;
  MARKET_SYNC_KEY?: string;
  /** 仅在本地显式设为 1 时免除写接口的 IP 限流。 */
  MARKET_DEV?: string;
  MP_SESSION_SECRET?: string;
  WX_APPID?: string;
  WX_APP_SECRET?: string;
}

/**
 * 处理函数收到的上下文。
 * 自行声明而不直接用 workers-types 的 EventContext，是为了与站点 tsconfig 的 DOM lib
 * 保持兼容（两套 Request/Response 声明混用会让 `astro check` 报类型冲突）。
 */
export interface MarketContext {
  request: Request;
  env: Partial<MarketEnv>;
  params: Record<string, string | string[]>;
  waitUntil(promise: Promise<unknown>): void;
  next(...args: unknown[]): Promise<unknown>;
}
