/**
 * 互助频道后端共用类型。
 *
 * 说明：
 * - 发布身份键见 merge.ts 的 identityKey，每个身份每周期一条记录，再次发布即合并。
 * - 运行时类型（D1Database）通过 `import type` 从 `@cloudflare/workers-types` 取，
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

/** 列表接口里的报价，包含该「发布人 × 作物」的举报数和点赞数。 */
export interface CropPriceEntryWithReports extends CropPriceEntry {
  updatedAt: number;
  reports: number;
  likes: number;
}

export interface CropPost {
  id: string;
  period: string;
  createdAt: number;
  updatedAt: number;
  profile: Publisher;
  entries: CropPriceEntryWithReports[];
}

export type MarketChannel = "crops" | "shop";

export interface ShopItem {
  itemId: number;
  inside?: boolean;
}

/** 列表接口里的商品时间、举报数和点赞数，参考价由前端查目录。 */
export interface ShopItemWithReports extends ShopItem {
  updatedAt: number;
  reports: number;
  likes: number;
}

export interface ShopPost {
  id: string;
  period: string;
  createdAt: number;
  updatedAt: number;
  profile: Publisher;
  items: ShopItemWithReports[];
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

/** Functions 运行环境：D1、静态资源和互助同步专用密钥。 */
export interface MarketEnv {
  DB: D1Database;
  ASSETS: Fetcher;
  KV?: KVNamespace;
  /** 市场默认只用 KV。旧版接口仅供显式回退。 */
  MARKET_STORAGE?: 'legacy' | 'kv';
  /** 互助同步接口（/api/market/import）的密钥：64 位小写十六进制；未配置时该接口返回 503 IMPORT_DISABLED */
  MARKET_SYNC_API_TOKEN?: string;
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

