import { hanInitials } from "./pinyin-initials.ts";

export interface SearchEntry {
  id: string | number;
  kind: string;
  name: string;
  en?: string;
  py: string;
  aliases?: string;
  sub?: string;
  displayNumber?: number;
  itemId?: number;
  icon?: string;
  href: string;
  uniPath: string;
}

export const searchTerms = (value: string) => value.trim().toLowerCase().split(/\s+/).filter(Boolean);
const han = /[\u3400-\u9fff]/;
const hanCharacter = /[\u3400-\u9fff]/g;
const initialsQuery = /^(?=.*[a-z])[a-z0-9]+$/;
const initialsCache = new Map<string, string>();

function pinyinInitials(text: string) {
  let initials = initialsCache.get(text);
  if (initials === undefined) {
    initials = text.replace(hanCharacter, char => hanInitials[char.charCodeAt(0) - 0x3400])
      .toLowerCase().replace(/[^a-z0-9]/g, "");
    initialsCache.set(text, initials);
  }
  return initials;
}

export function matchesTerms(terms: string[], ...values: (string | number | undefined)[]) {
  if (!terms.length) return true;
  const text = values.join(" ").toLowerCase();
  const missing = terms.filter(term => !text.includes(term));
  if (!missing.length) return true;
  if (!missing.every(term => initialsQuery.test(term))) return false;
  const initials = values.filter((value): value is string => typeof value === "string" && han.test(value)).map(pinyinInitials);
  return missing.every(term => initials.some(value => value.includes(term)));
}

export function islandSearch(keyword: string) {
  const text = keyword.trim();
  const explicit = /^(?:id\s*[:：]|[#＃])\s*/i.exec(text);
  const value = explicit ? text.slice(explicit[0].length) : text;
  const terms = searchTerms(text);
  return (id: number | undefined, ...fields: (string | undefined)[]) =>
    explicit || /^\d+$/.test(value) ? /^\d+$/.test(value) && Number(value) === id : matchesTerms(terms, ...fields);
}

export function searchWiki(entries: SearchEntry[], keyword: string, limit = 40) {
  const explicit = /^(?:id\s*[:：]|[#＃])\s*/i.exec(keyword.trim());
  const terms = searchTerms(explicit ? keyword.trim().slice(explicit[0].length) : keyword);
  if (!terms.length) return [];
  const result: { entry: SearchEntry; rank: number }[] = [];
  for (let entry of entries) {
    // 微信离线缓存可能仍提供旧索引，仅展示当前支持的分类和开服信息。
    if (entry.kind && !Object.prototype.hasOwnProperty.call(searchKindLabels, entry.kind)) continue;
    if (entry.kind === "milestone") {
      if (entry.id === "ms-code-end") continue;
      if (entry.id === "ms-launch" && entry.name.includes(" & ")) {
        entry = { ...entry, name: "全平台公测开服", py: "qptgckf quanpingtaigongcekaifu" };
      }
    }
    const { id, displayNumber, itemId, name, en, py, sub } = entry;
    const ids = [String(id).toLowerCase(), String(displayNumber ?? ""), String(itemId ?? "")];
    const matchId = (term: string) => ids.includes(/^\d+$/.test(term) ? term.replace(/^0+(?=\d)/, "") : term);
    const matches = terms.every(term => explicit || /^\d+$/.test(term)
      ? matchId(term)
      : matchesTerms([term], name, en, py, id, sub, entry.aliases));
    const compact = terms.join("");
    if (!matches && (explicit || !initialsQuery.test(compact) || !matchesTerms([compact], name, py))) continue;
    const rank = terms.every(matchId) ? 3 : name.toLowerCase() === terms.join(" ") ? 2
      : terms.every(term => name.toLowerCase().includes(term)) ? 1 : 0;
    result.push({ entry, rank });
  }
  return result.sort((a, b) => b.rank - a.rank).slice(0, limit).map(({ entry }) => entry);
}

export const searchKindLabels: Record<string, string> = {
  creature: "生物", recipe: "菜谱", "other-food": "补充体力", furniture: "家具", "furniture-set": "家具套装",
  appearance: "服饰", "appearance-set": "服饰套装", crop: "作物", "crop-variant": "作物变体", flower: "花卉",
  gathering: "采集", "growth-chain": "生长链", neighbor: "友邻", achievement: "成就",
  event: "活动", milestone: "时间线", "world-season": "星海奇季", "world-chapter": "星海章节", "world-island": "星屿",
  "world-activity": "星海活动", "world-tv": "电视购", shop: "商店", page: "页面", "starsea-island": "星海旅行",
  actions: "动作", "design-cards": "创想卡", "bazaar-shop": "街市商店", "loomix-shopping": "络米购物",
  "gift-boxes": "礼包", entertainment: "娱乐用具", "planet-decorations": "星球装饰", avatars: "头像", titles: "称号",
  "building-blueprints": "建筑图纸", "ground-designs": "路面与印花",
};
