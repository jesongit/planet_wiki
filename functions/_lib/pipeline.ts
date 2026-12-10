/** 路由处理函数的公共流程：环境检查、建表、同源校验、限流、目录读取。 */
import type { D1Database } from "@cloudflare/workers-types";
import type { MarketContext } from "./types.ts";
import type { CatalogIndex } from "./catalog.ts";
import { getCatalog, CatalogError } from "./catalog.ts";
import { ensureSchema } from "./schema.ts";
import { HttpError, assertSameOrigin, assertRateLimit, checkRateLimit, clientIp, cleanupRateLimits, isMarketDev } from "./http.ts";
import { verifyMpSession } from "./mp-session.ts";

/** 环境自检：缺 D1 绑定或 ASSETS 绑定时给出明确的 503，而不是 500 */
export function requireDb(ctx: MarketContext): D1Database {
  if (!ctx.env.DB) throw new HttpError(503, "NOT_CONFIGURED", "服务尚未配置数据库，请联系站长");
  return ctx.env.DB;
}

/** 读接口入口：建表 + 限流表清理（静默失败） */
export async function prepareRead(ctx: MarketContext): Promise<D1Database> {
  const db = requireDb(ctx);
  await ensureSchema(db);
  if (!isMarketDev(ctx.env)) fireAndForget(ctx, cleanupRateLimits(db));
  return db;
}

/**
 * 写接口入口：同源校验 → 建表 → 限流（IP + 10 分钟桶，20 次）→ 目录。
 * 顺序原则：越便宜的检查越先做，匿名请求在触碰数据库前就被挡掉。
 */
export async function prepareWrite(ctx: MarketContext): Promise<{ db: D1Database; catalog: CatalogIndex }> {
  const { db } = await prepareWriteNoCatalog(ctx);
  return { db, catalog: await requireCatalog(ctx) };
}

export async function requireCatalog(ctx: MarketContext): Promise<CatalogIndex> {
  try {
    return await getCatalog(ctx.env.ASSETS, new URL(ctx.request.url).origin);
  } catch (err) {
    if (err instanceof CatalogError) {
      console.error("[market] catalog unavailable:", err.message);
      throw new HttpError(503, "CATALOG_UNAVAILABLE", "物品目录暂时不可用，请稍后再试");
    }
    throw err;
  }
}

/** 写接口的公共前置：验证微信会话或浏览器来源，再建表和限流。 */
export async function prepareWriteNoCatalog(
  ctx: MarketContext,
  { cleanupExpiredLimits = false } = {},
): Promise<{ db: D1Database; actor: string }> {
  const session = await verifyMpSession(ctx.request, ctx.env);
  if (!session) assertSameOrigin(ctx.request);
  const db = requireDb(ctx);
  await ensureSchema(db);
  const ip = clientIp(ctx.request);
  const limit = await checkRateLimit(db, session?.subject ?? ip, undefined, session ? undefined : ctx.env);
  assertRateLimit(limit);
  if (cleanupExpiredLimits && !isMarketDev(ctx.env)) fireAndForget(ctx, cleanupRateLimits(db));
  return { db, actor: session?.subject ?? `ip:${ip}` };
}

/** 能用 waitUntil 就后台跑，否则直接等待并吞掉异常 */
function fireAndForget(ctx: MarketContext, p: Promise<unknown>): void {
  const guarded = p.catch((err) => console.error("[market] background task failed", err));
  try {
    ctx.waitUntil(guarded);
  } catch {
    void guarded;
  }
}

/** 路径参数取字符串 */
export function pathParam(ctx: MarketContext, name: string): string {
  const v = ctx.params[name];
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}
