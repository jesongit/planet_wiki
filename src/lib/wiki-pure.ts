export function creatureSizeLabel(range: { minCm: number; maxCm: number } | undefined) {
  return range ? `${range.minCm.toFixed(2)}–${range.maxCm.toFixed(2)} 厘米` : undefined;
}

export function creatureScoreLabel(scores: { totals: number[] } | undefined) {
  return scores?.totals.map((total, index) => `${index + 1} 星 ${total} 分`).join(" / ");
}

export function groups<T>(rows: T[], key: (row: T) => string) {
  const result = new Map<string, T[]>();
  for (const row of rows) {
    const group = key(row);
    if (!result.has(group)) result.set(group, []);
    result.get(group)!.push(row);
  }
  return [...result];
}

export function shortRegion(v: string) {
  if (!v) return "";
  return v.replace(/星屿特产$/, "") || v;
}

/** 生境显示：去掉「（按键名释义）」这类仅含注释名的括号片段 */
export function shortHabitat(v: string) {
  if (!v) return "";
  return v.replace(/\s*[（(]\s*按键名释义\s*[）)]/g, "");
}

export function shortWeather(v: string) {
  if (!v) return "";
  return v === "任意天气" ? "任意" : v;
}

export function shortAppliance(v: string) {
  if (!v) return "";
  return v === "通用厨具" ? "通用" : v;
}

export function shortTypeCn(v: string) {
  if (!v) return "";
  if (v === "常规菜谱") return "常规";
  if (v === "初始自带") return "初始";
  return v;
}

export const faq = (entries: { question: string; answer: string }[]) => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: entries.map(({ question, answer }) => ({
    "@type": "Question",
    name: question,
    acceptedAnswer: { "@type": "Answer", text: answer },
  })),
});
