/**
 * 请求体校验（服务端为准，前端同规则预检）。规则见 docs/mutual-market-plan.md §3.3。
 * 本模块是纯逻辑：不依赖 env / Workers API，方便 `node --test` 直接测试。
 */
import type { CropPriceEntry, Publisher, ShopItem, ValidationError } from "./types.ts";
import { effectivePriceRange, type CatalogIndex } from "./catalog.ts";

export type Valid<T> = { ok: true; value: T };
export type Invalid = { ok: false; error: ValidationError };
export type Result<T> = Valid<T> | Invalid;

const invalid = (field: string, message: string, code = "INVALID_FIELD"): Invalid => ({
  ok: false,
  error: { code, message, field },
});

export const LIMITS = {
  nickMax: 16,
  starCodeMax: 32,
  uidMax: 20,
  cropEntriesMin: 1,
  cropEntriesMax: 60,
  shopItemsMin: 1,
  shopItemsMax: 30,
} as const;

/** 按码点计长度（避免 emoji / 生僻字被算成 2 个） */
export function countChars(s: string): number {
  return Array.from(s).length;
}

/** 剔除 C0/C1 控制字符（保留换行与制表符可选） */
export function stripControlChars(s: string, keepWhitespace = false): string {
  return keepWhitespace ? s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, "") : s.replace(/[\u0000-\u001F\u007F-\u009F]/g, "");
}

const STAR_CODE_RE = /^[A-Za-z0-9_-]{1,32}$/;
const UID_RE = /^\d{1,20}$/;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * 身份归一化 + 校验。
 * - nick：去首尾空白、剔除控制字符，≤ 16 字符；缺省为空串
 * - starCode：去首尾空白、剔除控制字符；非空时须为半角字母数字 `-` `_`，1–32 位
 * - uid：兼容旧版安全整数；长 UID 和带前导零的 UID 须传字符串，非空时为 1–20 位数字
 * - starCode 与 uid 至少一个非空
 */
export function normalizeProfile(input: unknown): Result<Publisher> {
  if (!isPlainObject(input)) return invalid("profile", "请填写身份信息");
  const nickRaw = input.nick ?? "";
  if (typeof nickRaw !== "string") return invalid("nick", "昵称格式不正确");
  const nick = stripControlChars(nickRaw).trim();
  if (countChars(nick) > LIMITS.nickMax) return invalid("nick", `昵称最多 ${LIMITS.nickMax} 个字符`);

  const starRaw = input.starCode ?? "";
  if (typeof starRaw !== "string") return invalid("starCode", "星空码格式不正确");
  const starCode = stripControlChars(starRaw).trim();
  if (starCode && !STAR_CODE_RE.test(starCode)) {
    return invalid("starCode", "星空码只能包含字母、数字、- 和 _，长度 1–32 位");
  }

  const uidRaw = input.uid ?? "";
  let uid: string;
  if (typeof uidRaw === "number" && Number.isSafeInteger(uidRaw) && uidRaw >= 0) uid = String(uidRaw);
  else if (typeof uidRaw === "string") uid = uidRaw.trim();
  else if (typeof uidRaw === "number") return invalid("uid", "UID 应为非负安全整数，长 UID 请用数字字符串");
  else return invalid("uid", "UID 只能填数字");
  if (uid && !UID_RE.test(uid)) return invalid("uid", `UID 只能填数字，长度 1–${LIMITS.uidMax} 位`);

  if (!starCode && !uid) return invalid("uid", "星空码和 UID 至少填一个");
  return { ok: true, value: { nick, starCode, uid } };
}

function toInt(v: unknown): number | null {
  if (typeof v === "number" && Number.isInteger(v)) return v;
  if (typeof v === "string" && /^-?\d+$/.test(v.trim())) {
    const n = Number(v.trim());
    return Number.isSafeInteger(n) ? n : null;
  }
  return null;
}

/**
 * 菜价条目：cropId 必须在目录中（目录只含取得到普通档区间的作物）、不重复、1–60 条；
 * price 按该作物的 priceMin/priceMax 取整数，目录缺失区间时才回退全局兜底。
 */
export function validateCropEntries(input: unknown, index: CatalogIndex): Result<CropPriceEntry[]> {
  if (!Array.isArray(input)) return invalid("entries", "请至少添加一条报价");
  if (input.length < LIMITS.cropEntriesMin) return invalid("entries", "请至少添加一条报价");
  if (input.length > LIMITS.cropEntriesMax) return invalid("entries", `一次最多提交 ${LIMITS.cropEntriesMax} 条报价`);
  const seen = new Set<number>();
  const out: CropPriceEntry[] = [];
  for (let i = 0; i < input.length; i++) {
    const row = input[i];
    const field = `entries[${i}]`;
    if (!isPlainObject(row)) return invalid(field, "报价格式不正确");
    const cropId = toInt(row.cropId);
    // 目录只收录取得到普通档价格区间的作物；不在目录里的一律不支持报价
    if (cropId === null || !index.cropIds.has(cropId)) return invalid(`${field}.cropId`, "该作物暂不支持报价，请重新选择");
    if (seen.has(cropId)) return invalid(`${field}.cropId`, "同一种作物只能报一次价");
    seen.add(cropId);
    const price = toInt(row.price);
    if (price === null) return invalid(`${field}.price`, "价格需要是整数");
    const range = effectivePriceRange(index, cropId);
    if (price < range.min || price > range.max) {
      const name = index.catalog.crops.crops.find((c) => c.cropId === cropId)?.name ?? "该作物";
      return invalid(`${field}.price`, `${name}菜价应在 ${range.min}–${range.max} 之间`);
    }
    out.push({ cropId, price });
  }
  return { ok: true, value: out };
}

/**
 * 商店条目：itemId 必须在目录中、不重复、1–30 条。
 * 价格取目录参考价，提交的 price 字段一律忽略。
 */
export function validateShopItems(input: unknown, index: CatalogIndex, source: "manual" | "world" = "manual"): Result<ShopItem[]> {
  const max = source === "world" ? 150 : LIMITS.shopItemsMax;
  if (!Array.isArray(input)) return invalid("items", "请至少添加一件商品");
  if (input.length < LIMITS.shopItemsMin) return invalid("items", "请至少添加一件商品");
  if (input.length > max) return invalid("items", `一次最多添加 ${max} 件商品`);
  const seen = new Set<number>();
  const out: ShopItem[] = [];
  for (let i = 0; i < input.length; i++) {
    const row = input[i];
    const field = `items[${i}]`;
    if (!isPlainObject(row)) return invalid(field, "商品格式不正确");
    const itemId = toInt(row.itemId);
    if (itemId === null || !index.itemIds.has(itemId)) return invalid(`${field}.itemId`, "未知的商品，请重新选择");
    if (seen.has(itemId)) return invalid(`${field}.itemId`, "同一件商品只能添加一次");
    if (row.inside !== undefined && typeof row.inside !== "boolean") {
      return invalid(`${field}.inside`, "商店内部标记需要为是或否");
    }
    seen.add(itemId);
    out.push(row.inside === undefined ? { itemId } : { itemId, inside: row.inside });
  }
  return { ok: true, value: out };
}
