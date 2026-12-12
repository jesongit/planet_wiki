import { SITE_HOME, SITE_NAME } from "./site.ts";

type RedeemCode = {
  code: string;
  reward?: string | null;
  startTime?: string | null;
  endTime?: string | null;
};
type Quantity = { name: string; qty: number };

export function canShareCode(code: RedeemCode, now = Date.now()): boolean {
  return !!code.code.trim() && (!code.startTime || Date.parse(code.startTime) <= now)
    && (!code.endTime || now < Date.parse(code.endTime));
}

export function redeemCodesShareText(region: string, codes: readonly RedeemCode[], now = Date.now()): string {
  const lines = codes.filter(code => canShareCode(code, now)).map(({ code, reward }) => {
    const contents = reward?.trim().replace(/^[^：:、×]*(?:小礼|礼包|礼盒|好礼)\s*[：:]\s*/, "");
    return contents ? `${code}：${contents}` : code;
  });
  if (!lines.length) return "";
  return [
    `🎁 星布谷地｜${region}兑换码`,
    ...lines,
    "及时兑换，避免兑换码过期～",
    `${SITE_NAME}：${SITE_HOME}`,
  ].join("\n");
}

export function materialsShareText(items: readonly Quantity[], materials: readonly Quantity[]): string {
  if (!items.length || !materials.length) return "";
  return [
    "📋 星布谷地｜制作材料",
    "制作物品",
    ...items.map(({ name, qty }) => `${name} x${qty}`),
    "",
    "材料清单",
    ...materials.map(({ name, qty }) => `${name} ×${qty}`),
  ].join("\n");
}
