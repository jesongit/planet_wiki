const keyPattern = /^mkt_sync_[A-Za-z0-9_-]{43}$/;

// 上传和查询摘要使用同一专用密钥。不接受网站会话或其他服务的令牌。
export function checkSyncAccess(request: Request, key?: string): 401 | 503 | null {
  if (!key || !keyPattern.test(key)) return 503;
  const header = request.headers.get('Authorization');
  if (!header?.startsWith('Bearer ')) return 401;
  const token = header.slice(7);
  if (!keyPattern.test(token)) return 401;
  const subtle = crypto.subtle as SubtleCrypto & { timingSafeEqual?(a: Uint8Array, b: Uint8Array): boolean };
  if (subtle.timingSafeEqual) {
    const encoder = new TextEncoder();
    return subtle.timingSafeEqual(encoder.encode(key), encoder.encode(token)) ? null : 401;
  }
  // Node WebCrypto 没有 Workers 扩展。两端均为已校验的定长 ASCII。
  let diff = 0;
  for (let i = 0; i < key.length; i++) diff |= key.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0 ? null : 401;
}
