/**
 * 举报和点赞的参数解析。
 * 商品卡片排序由前端负责，服务端 GET 按发布更新时间倒序返回。
 */

/** 举报目标的 postId 是 12 字节 base64url，校验也接受演示记录的 ID。 */
export function parseTargetId(v: unknown): string | null {
  return typeof v === "string" && /^[A-Za-z0-9_-]{4,32}$/.test(v) ? v : null;
}

/** key = 作物 ID 或物品 ID：非负整数（数字或纯数字字符串） */
export function parseReportKey(v: unknown): number | null {
  if (typeof v === "number") return Number.isInteger(v) && v >= 0 ? v : null;
  if (typeof v === "string" && /^\d{1,12}$/.test(v.trim())) return Number(v.trim());
  return null;
}
