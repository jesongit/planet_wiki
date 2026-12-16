import { HttpError, handle, json } from "../../_lib/http.ts";
import { readImport, saveConsignmentImport, saveImport } from "../../_lib/market-import.ts";
import { clearRankedCache } from "../../_lib/list-cache.ts";
import { marketPeriods } from "../../_lib/period.ts";
import { requireCatalog, requireDb } from "../../_lib/pipeline.ts";
import { ensureSchema } from "../../_lib/schema.ts";
import type { MarketContext } from "../../_lib/types.ts";

const TOKEN = /^[0-9a-f]{64}$/;

async function authorize({ env, request }: MarketContext) {
  if (env.MARKET_STORAGE !== 'legacy') throw new HttpError(410, 'IMPORT_DISABLED', '市场同步已迁移到本机插件');
  const secret = env.MARKET_SYNC_API_TOKEN;
  if (!secret || !TOKEN.test(secret)) throw new HttpError(503, "IMPORT_DISABLED", "站点尚未配置互助同步密钥");
  const token = request.headers.get("Authorization")?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
  const unauthorized = () => new HttpError(401, "UNAUTHORIZED", "API_TOKEN 无效");
  if (!token) throw unauthorized();

  // 用验证签名的方式比较密钥，避免按字符提前退出。
  const encoder = new TextEncoder();
  const algorithm = { name: "HMAC", hash: "SHA-256" };
  const [expected, supplied] = await Promise.all([
    crypto.subtle.importKey("raw", encoder.encode(secret), algorithm, false, ["sign"]),
    crypto.subtle.importKey("raw", encoder.encode(token), algorithm, false, ["verify"]),
  ]);
  const message = encoder.encode("market-import");
  const signature = await crypto.subtle.sign("HMAC", expected, message);
  if (!(await crypto.subtle.verify("HMAC", supplied, signature, message))) throw unauthorized();
}

export const onRequestGet = (ctx: MarketContext) => handle(async () => {
  await authorize(ctx);
  requireDb(ctx);
  return json(marketPeriods());
});

export const onRequestPost = (ctx: MarketContext) => handle(async () => {
  await authorize(ctx);
  const db = requireDb(ctx);
  const now = Date.now();
  const data = await readImport(ctx.request, now);
  if (data.channel === "consignments") return json(await saveConsignmentImport(db, data, now));
  const catalog = await requireCatalog(ctx);
  await ensureSchema(db);
  const result = await saveImport(db, data, catalog, now);
  if (result.inserted || result.merged) await clearRankedCache(ctx, data.channel, data.period);
  return json(result);
});
