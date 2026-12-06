import type { MarketContext } from "./types.ts";
import { badRequest, clientIp, handle, json, notFound, readJsonBody } from "./http.ts";
import { sha256Hex } from "./crypto.ts";
import { cropPeriod, shopPeriod } from "./period.ts";
import { parseReportKey, parseTargetId } from "./ranking.ts";
import { clearRankedCache } from "./list-cache.ts";
import { setReaction } from "./db.ts";
import { prepareWriteNoCatalog } from "./pipeline.ts";

export const handleReaction = (ctx: MarketContext, kind: "report" | "like"): Promise<Response> => handle(async () => {
  const action = kind === "report" ? "举报" : "点赞";
  const { db } = await prepareWriteNoCatalog(ctx);
  const body = (await readJsonBody(ctx.request)) as Record<string, unknown> | null;
  const postId = parseTargetId(body?.postId);
  if (!postId) throw badRequest({ code: "INVALID_FIELD", message: `${action}目标不正确`, field: "postId" });
  const catalogId = parseReportKey(body?.catalogId);
  if (catalogId === null) throw badRequest({ code: "INVALID_FIELD", message: `${action}对象不正确`, field: "catalogId" });
  const active = body?.active;
  if (active !== undefined && typeof active !== "boolean") {
    throw badRequest({ code: "INVALID_FIELD", message: `${action}状态不正确`, field: "active" });
  }

  const ipHash = await sha256Hex(`ip:${clientIp(ctx.request)}`);
  const now = Date.now();
  const crop = cropPeriod(now).period;
  const shop = shopPeriod(now).period;
  const result = await setReaction(db, kind, {
    postId, catalogId, ipHash, now, cropPeriod: crop, shopPeriod: shop,
  }, active);
  if (result === null) throw notFound(`这条信息已不存在，无需${action}`);
  await Promise.all([clearRankedCache(ctx, "crops", crop), clearRankedCache(ctx, "shop", shop)]);
  return json(result);
});
