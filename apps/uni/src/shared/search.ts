export interface SearchEntry {
  id: string | number;
  kind: string;
  name: string;
  en?: string;
  py: string;
  sub?: string;
  displayNumber?: number;
  icon?: string;
  href: string;
  uniPath: string;
}

export const searchTerms = (value: string) => value.trim().toLowerCase().split(/\s+/).filter(Boolean);
export const matchesTerms = (terms: string[], ...values: (string | number | undefined)[]) => {
  const text = values.join(" ").toLowerCase();
  return terms.every(term => text.includes(term));
};

export function searchWiki(entries: SearchEntry[], keyword: string, limit = 40) {
  const explicit = /^(?:id\s*[:：]|[#＃])\s*/i.exec(keyword.trim());
  const terms = searchTerms(explicit ? keyword.trim().slice(explicit[0].length) : keyword);
  if (!terms.length) return [];
  const result: { entry: SearchEntry; rank: number }[] = [];
  for (const entry of entries) {
    const { id, displayNumber, name, en, py, sub } = entry;
    const ids = [String(id).toLowerCase(), String(displayNumber ?? "")];
    const matchId = (term: string) => ids.includes(/^\d+$/.test(term) ? term.replace(/^0+(?=\d)/, "") : term);
    const matches = terms.every(term => explicit || /^\d+$/.test(term)
      ? matchId(term)
      : matchesTerms([term], name, en, py, id, sub));
    const compact = terms.join("");
    if (!matches && (explicit || !/^[a-z]+$/.test(compact) || !py.includes(compact))) continue;
    const rank = terms.every(matchId) ? 3 : name.toLowerCase() === terms.join(" ") ? 2
      : matchesTerms(terms, name) ? 1 : 0;
    result.push({ entry, rank });
  }
  return result.sort((a, b) => b.rank - a.rank).slice(0, limit).map(({ entry }) => entry);
}

export const searchKindLabels: Record<string, string> = {
  creature: "生物", recipe: "菜谱", "other-food": "补充体力", furniture: "家具", "furniture-set": "家具套装",
  appearance: "服饰", "appearance-set": "服饰套装", crop: "作物", "crop-variant": "作物变体", flower: "花卉",
  gathering: "采集", "growth-chain": "生长链", neighbor: "友邻", achievement: "成就", "redeem-code": "兑换码",
  event: "活动", milestone: "时间线", "world-season": "星海奇季", "world-chapter": "星海章节", "world-island": "星屿",
  "world-activity": "星海活动", "world-tv": "电视购", shop: "商店",
};
