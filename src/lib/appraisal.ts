// D1807739，2026-12-14。每个标签按 catalog 的 itemIds 顺序保留 ID、名称和品质。
import catalog from './appraisal.json' with { type: 'json' };
import { itemQuality } from './catalog-quality.ts';

export const { themes, tags } = catalog;
type Tag = typeof tags[number];
const grades: Record<number, string> = catalog.grades.rankGrade;

export function parseQuestion(input: string) {
  const text = input.replace(/\s/g, '');
  const matched = themes.filter(t => text.includes(t.name.replace(/的$/, '')));
  const theme = matched.length === 1 ? matched[0] : undefined;
  // 龙虾、螯虾不能同时命中「虾」。多个独立标签留给玩家确认。
  const hits = tags.filter(t => text.includes(t.name));
  const options = hits.filter(t => !hits.some(other => other !== t && other.name.includes(t.name)));
  const tag = options.length === 1 ? options[0] : undefined;
  return { theme, tag: theme && tag && theme.tagIds.includes(tag.id) ? tag : undefined };
}

export function candidateGroups(tag: Tag) {
  // ed-334 F15 的 1（蓝）和 0（白）都评为 B，分组与颜色必须使用原始品质。
  const ranks = [...new Set(tag.items.map(item => item.rank))].sort((a, b) => (b ?? -1) - (a ?? -1));
  return ranks.map(rank => ({
    quality: itemQuality(rank ?? undefined),
    grade: rank === null ? '品质未知' : `稀有度 ${grades[rank]}`,
    items: tag.items.filter(item => item.rank === rank),
  }));
}

export function addedGrade(base: string, real: string) {
  if (!/^\d+$/.test(base) || !/^\d+$/.test(real)) return;
  const a = Number(base), b = Number(real);
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a <= 0) return;
  const percent = Math.floor((b - a) / a * 100);
  const band = catalog.grades.priceBands.find(x => percent >= x.minInclusive && percent < x.maxExclusive);
  if (band) return { percent, grade: band.grade };
}
