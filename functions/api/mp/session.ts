import { handle, HttpError, isMarketDev, json, readJsonBody } from "../../_lib/http.ts";
import { signMpSession } from "../../_lib/mp-session.ts";
import type { MarketContext } from "../../_lib/types.ts";

async function exchangeCode(code: string, env: MarketContext["env"]) {
  const { WX_APPID, WX_APP_SECRET } = env;
  if (!WX_APPID || !WX_APP_SECRET) {
    if (isMarketDev(env) && /^dev:.+$/.test(code)) return code;
    throw new HttpError(503, "WX_NOT_CONFIGURED", "微信登录服务尚未配置");
  }
  const params = new URLSearchParams({
    appid: WX_APPID, secret: WX_APP_SECRET, js_code: code, grant_type: "authorization_code",
  });
  const response = await fetch("https://api.weixin.qq.com/sns/jscode2session?" + params, {
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  const result = response?.ok ? await response.json().catch(() => null) as { openid?: string; errcode?: number } | null : null;
  if (!result || result.errcode === -1) throw new HttpError(502, "WX_UNAVAILABLE", "微信登录服务暂时不可用，请重试");
  if (typeof result.openid !== "string" || !result.openid) throw new HttpError(401, "INVALID_WX_CODE", "微信登录凭证无效，请重试");
  return result.openid;
}

export const onRequestPost = (ctx: MarketContext) => handle(async () => {
  const body = await readJsonBody(ctx.request) as { code?: unknown } | null;
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  if (!code || code.length > 256) throw new HttpError(400, "INVALID_FIELD", "请提供有效的微信登录凭证", "code");
  if (!ctx.env.MP_SESSION_SECRET && !isMarketDev(ctx.env)) {
    throw new HttpError(503, "MP_SESSION_DISABLED", "微信会话服务尚未配置");
  }
  return json(await signMpSession(await exchangeCode(code, ctx.env), ctx.env));
});
