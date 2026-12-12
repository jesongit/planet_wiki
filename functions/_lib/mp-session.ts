import { sha256Hex, toBase64Url } from "./crypto.ts";
import { HttpError, isMarketDev } from "./http.ts";
import type { MarketEnv } from "./types.ts";

export type MpSessionEnv = Pick<MarketEnv, "MP_SESSION_SECRET" | "MARKET_DEV">;
const encoder = new TextEncoder();
const algorithm = { name: "HMAC", hash: "SHA-256" };
const lifetime = 2 * 60 * 60;

function signingKey(env: MpSessionEnv, usage: "sign" | "verify") {
  const secret = env.MP_SESSION_SECRET || (isMarketDev(env) ? "planet-wiki-local-mp-session" : "");
  if (!secret) throw new HttpError(503, "MP_SESSION_DISABLED", "微信会话服务尚未配置");
  return crypto.subtle.importKey("raw", encoder.encode(secret), algorithm, false, [usage]);
}

function fromBase64Url(value: string) {
  return Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), char => char.charCodeAt(0));
}

export async function signMpSession(openid: string, env: MpSessionEnv, now = Date.now()) {
  const key = await signingKey(env, "sign");
  const iat = Math.floor(now / 1000);
  const exp = iat + lifetime;
  const sub = await sha256Hex(openid);
  const message = "mp." + toBase64Url(encoder.encode(JSON.stringify({ sub, iat, exp })));
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return { token: message + "." + toBase64Url(new Uint8Array(signature)), expiresAt: exp * 1000 };
}

export async function verifyMpSession(request: Request, env: MpSessionEnv) {
  const bearer = request.headers.get("Authorization")?.match(/^Bearer\s+(mp\..*)$/i)?.[1];
  if (!bearer) return null;
  const key = await signingKey(env, "verify");
  const invalid = () => new HttpError(401, "INVALID_SESSION", "微信会话已失效，请重新登录");
  const parts = /^mp\.([A-Za-z0-9_-]{1,200})\.([A-Za-z0-9_-]{43})$/.exec(bearer);
  if (!parts) throw invalid();
  const [, payload, signature] = parts;
  const bytes = fromBase64Url(signature);
  if (toBase64Url(bytes) !== signature ||
    !(await crypto.subtle.verify("HMAC", key, bytes, encoder.encode("mp." + payload)))) throw invalid();

  let claims: { sub?: unknown; iat?: unknown; exp?: unknown } | null;
  try {
    claims = JSON.parse(new TextDecoder().decode(fromBase64Url(payload)));
  } catch {
    throw invalid();
  }
  const { sub, iat, exp } = claims ?? {};
  const now = Math.floor(Date.now() / 1000);
  if (typeof sub !== "string" || !/^[0-9a-f]{64}$/.test(sub) ||
    typeof iat !== "number" || !Number.isInteger(iat) || iat > now ||
    typeof exp !== "number" || exp <= now || exp !== iat + lifetime) throw invalid();
  return { subject: "mp:" + sub };
}
