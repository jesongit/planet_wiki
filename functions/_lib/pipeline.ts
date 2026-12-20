import { marketData } from './site-data.ts';
import { buildCatalogIndex, assertCatalogShape, getCatalog, CatalogError, type CatalogIndex } from "./catalog.ts";
import { HttpError } from "./http.ts";
import type { MarketContext } from "./types.ts";

export async function requireCatalog(ctx: MarketContext): Promise<CatalogIndex> {
  try {
    const directory = await marketData(ctx.env.KV, 'market').catch(() => { throw new CatalogError('资料读取失败'); });
    if (directory) return buildCatalogIndex(assertCatalogShape(directory));
    return await getCatalog(ctx.env.ASSETS, new URL(ctx.request.url).origin);
  } catch (err) {
    if (err instanceof CatalogError) {
      console.error("[market] catalog unavailable");
      throw new HttpError(503, "CATALOG_UNAVAILABLE", "物品目录暂时不可用，请稍后再试");
    }
    throw err;
  }
}

/** 路径参数取字符串 */
export function pathParam(ctx: MarketContext, name: string): string {
  const v = ctx.params[name];
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}
