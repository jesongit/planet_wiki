/**
 * sha-256 与随机 id 工具，全部使用 WebCrypto（Workers 与 Node 24 都自带，无需额外依赖）。
 * 用途：限流 key 里对 IP 做哈希（不落明文）、生成记录 id。
 */

export function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** 生成 url 安全的随机 id（默认 12 字节 → 16 个字符） */
export function randomId(bytes = 12): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return toBase64Url(buf);
}

/** sha-256 → 小写 hex */
export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
