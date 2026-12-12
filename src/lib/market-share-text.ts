import { SITE_HOME } from "./site.ts";

export type ShareProfile = { nick?: string; starCode?: string; uid?: string };
export type ShareRow = { profile: ShareProfile; price?: number; inside?: boolean };
type PersonalItem = { name: string; price?: number; inside?: boolean };
const market = `${SITE_HOME}mutual/#`;
const cropLink = `更多菜价：${market}crops`;
const shopLink = `更多在售：${market}shop`;
const medals = ["🥇", "🥈", "🥉"];
const indices = ["①", "②", "③"];
const field = (value?: string) => value?.trim() || "暂无";
const money = (price?: number | null) => price != null && Number.isFinite(price) ? `${price}碎钱` : "暂无";
const publisher = ({ nick, starCode }: ShareProfile) => `${field(nick)} 星空码 ${field(starCode)}`;
const byPrice = (a: ShareRow, b: ShareRow) => (b.price ?? -Infinity) - (a.price ?? -Infinity);

// 周期归属服务端游戏日。凌晨仍属于前一天的夜间场，不依赖分享者设备时区。
function cropTime(period: string | undefined, format: "all" | "single" | "personal") {
  const match = period?.match(/^\d{4}-(\d\d)-(\d\d)-([012])$/);
  if (!match) return "暂无";
  const date = `${Number(match[1])}月${Number(match[2])}日`;
  const [label, start, end] = [
    ["上午场", "06:00", "12:00"], ["下午场", "12:00", "20:00"], ["夜间场", "20:00", "次日06:00"],
  ][Number(match[3])];
  if (format === "all") return `${date} ${label}（${start}–${end}）`;
  return `${date}${format === "single" ? " " : ""}${label} ${end}刷新`;
}

export function shareAllCropsText(rows: readonly (ShareRow & { name: string })[], period?: string) {
  if (!rows.length) return "";
  return ["🥬 星布谷地｜今日最高菜价", cropTime(period, "all"),
    ...rows.map(({ name, price, profile }) => `${field(name)} ${money(price)} ${publisher(profile)}`), cropLink].join("\n");
}

export function sharePersonalText(kind: "crops" | "shop", profile: ShareProfile, items: readonly PersonalItem[], period?: string) {
  if (!items.length) return "";
  const owner = [profile.nick, profile.starCode, profile.uid].map(field).join(" ");
  if (kind === "shop") {
    return ["🛍️ 我家的格连商店上新啦！", owner, ...items.map(item => `· ${field(item.name)}`), shopLink].join("\n");
  }
  return ["🥬 来我家卖菜啦！", owner, cropTime(period, "personal"),
    items.map(item => `${field(item.name)} ${money(item.price)}`).join(" | "), `分享我的菜价：${market}crops`].join("\n");
}

export function shareListingText(kind: "crops" | "shop" | "consignments", name: string, rows: readonly ShareRow[],
  period?: string, referencePrice?: number | null) {
  if (!rows.length) return "";
  if (kind === "crops") {
    const top = [...rows].sort(byPrice).slice(0, 3);
    return [`🍅 星布谷地｜${field(name)}收购价`, cropTime(period, "single"),
      ...top.map(({ price, profile }, i) => `${medals[i]} ${money(price)} ${publisher(profile)}`), cropLink].join("\n");
  }
  const sellers = rows.slice(0, 3).map(({ profile }, i) => `${indices[i]} ${publisher(profile)}`);
  if (kind === "shop") return ["🛍️ 星布谷地｜格连商店", `${field(name)} ${money(referencePrice)}`, ...sellers, shopLink].join("\n");
  return [`📦 星布谷地｜${field(name)}寄售`, ...sellers, "库存随时变化，以实际寄售为准。", `更多寄售：${market}consignments`].join("\n");
}
