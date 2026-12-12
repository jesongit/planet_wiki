import type { KVNamespace, D1Database } from "@cloudflare/workers-types";
import type { MarketContext } from "../../_lib/types.ts";
import {
  BackupError, CODE_PATTERN, MAX_DIRECT_LINK, MAX_TOKEN_LENGTH, REF_PATTERN, SHARE_CODE_LENGTH, SHORT_ORIGIN,
  TOKEN_PATTERN, decodeBackup, importLink, importValue, readBackupBytes,
} from "../../../src/lib/journal-backup.ts";
import { HttpError, assertRateLimit, assertSameOrigin, checkRateLimit, cleanupRateLimits, clientIp, handle, isMarketDev, json } from "../../_lib/http.ts";
import { ensureSchema } from "../../_lib/schema.ts";
import { verifyMpSession, type MpSessionEnv } from "../../_lib/mp-session.ts";

interface Env extends MpSessionEnv {
  DB: D1Database;
  KV?: KVNamespace;
  SLINK_ADMIN_TOKEN?: string;
  SLINK?: { fetch(url: string, options: RequestInit): Promise<Response> };
}

function fetchShortLink(env: Env, path: string, options: RequestInit) {
  const url = SHORT_ORIGIN + path;
  return env.SLINK ? env.SLINK.fetch(url, options) : fetch(url, options);
}

const storageKey = (ref: string) => `journal-backup:${ref.slice(1)}`;

type ShareContext = Pick<MarketContext, "request" | "waitUntil"> & { env: Env };

export const onRequestPost = ({ request, env, waitUntil }: ShareContext): Promise<Response> => handle(async () => {
  const session = await verifyMpSession(request, env);
  if (!session) assertSameOrigin(request);
  const secret = env.SLINK_ADMIN_TOKEN;
  if (!secret) throw new HttpError(503, "SHORT_CONFIG", "分享码服务尚未配置令牌，可以使用导入链接");
  if (!request.body || Number(request.headers.get("content-length")) > MAX_TOKEN_LENGTH) {
    throw new HttpError(400, "INVALID_BACKUP", "压缩备份为空或超出容量");
  }
  if (session || !isMarketDev(env)) {
    await ensureSchema(env.DB);
    assertRateLimit(await checkRateLimit(env.DB, `journal-share:${session?.subject ?? clientIp(request)}`));
    waitUntil(cleanupRateLimits(env.DB).catch(() => {}));
  }

  let token: string;
  try {
    token = new TextDecoder("utf-8", { fatal: true }).decode(await readBackupBytes(request.body, MAX_TOKEN_LENGTH));
    await decodeBackup(token);
  } catch (error) {
    throw new HttpError(400, "INVALID_BACKUP", error instanceof BackupError ? error.message : "压缩备份无效");
  }

  let link = importLink(token);
  if (link.length > MAX_DIRECT_LINK) {
    if (!env.KV) throw new HttpError(503, "BACKUP_STORAGE_UNAVAILABLE", "当前环境无法为大备份生成分享码，可以使用导入链接");
    const ref = "@" + crypto.randomUUID().replaceAll("-", "");
    await env.KV.put(storageKey(ref), token);
    link = importLink(ref);
  }
  const upstream = await fetchShortLink(env, "/api/links", {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({ url: link, length: SHARE_CODE_LENGTH }),
    // 创建成功的响应也带有 Location，保留原响应以读取分享码。
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
  }).catch(error => {
    console.warn("[journal-share] short-link create request failed", error);
    return null;
  });
  if (upstream?.status === 401 || upstream?.status === 403) {
    throw new HttpError(502, "SHORT_AUTH", "短链服务拒绝了当前配置的令牌，可以使用导入链接");
  }
  if (upstream?.status === 409) {
    throw new HttpError(409, "SHORT_CAPACITY", "六位分享码已用完，可以使用导入链接");
  }
  const result = upstream?.ok ? await upstream.json().catch(() => null) as { code?: string } | null : null;
  if (typeof result?.code !== "string" || !CODE_PATTERN.test(result.code)) {
    if (upstream) console.warn("[journal-share] unexpected short-link create response", upstream.status);
    throw new HttpError(502, "SHORT_UNAVAILABLE", "暂时无法生成分享码，请稍后重试");
  }
  return json({ code: result.code });
});

export const onRequestGet = ({ request, env }: ShareContext): Promise<Response> => handle(async () => {
  const params = new URL(request.url).searchParams;
  const ref = params.get("ref");
  if (ref !== null) {
    if (!REF_PATTERN.test(ref)) throw new HttpError(400, "INVALID_REF", "导入链接无效");
    if (!env.KV) throw new HttpError(503, "BACKUP_STORAGE_UNAVAILABLE", "当前环境无法读取大备份分享码，请在正式站点导入");
    const token = await env.KV.get(storageKey(ref));
    if (!token) throw new HttpError(404, "BACKUP_NOT_FOUND", "暂未找到备份，刚生成的链接请稍后重试");
    return json({ token });
  }

  const code = params.get("code");
  if (!code || !CODE_PATTERN.test(code)) throw new HttpError(400, "INVALID_CODE", "分享码格式有误");
  const upstream = await fetchShortLink(env, `/${code}`, {
    method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!upstream || upstream.status >= 500) {
    throw new HttpError(502, "SHORT_UNAVAILABLE", "暂时无法读取分享码，请稍后重试");
  }
  const location = upstream.status === 302 ? upstream.headers.get("Location") : null;
  const target = location ? URL.parse(location) : null;
  const value = target && importValue(target);
  if (!value || (!REF_PATTERN.test(value) && !TOKEN_PATTERN.test(value))) {
    throw new HttpError(404, "CODE_NOT_FOUND", "找不到这个分享码对应的手账备份");
  }
  return json({ token: value });
});
