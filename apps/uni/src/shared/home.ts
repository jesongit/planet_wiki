import type { announcement } from "../../../../src/lib/announcement";
import { effectiveCreatureStar } from "../../../../src/lib/journal-backup.ts";
import { state } from "./journal";

export interface CollectionMetric {
  category: string;
  label: string;
  shortLabel: string;
  href: string;
  key: string;
  total: number;
  ids?: string;
  aliases?: string;
  scores?: string;
}

export interface Activity {
  id: string;
  title: string;
  region: string;
  badge?: string;
  coverImage?: string;
  startTime: string | null;
  endTime: string | null;
  startLabel?: string;
  endLabel?: string;
  url?: string;
  category?: string;
  color?: string;
  summary?: string;
  rewards?: string[];
  rules?: string[];
}

export interface Code {
  id: string;
  code: string;
  region: string;
  reward: string;
  startTime: string | null;
  endTime: string | null;
  endLabel?: string;
  validityType: string;
}

export interface HomeData {
  season?: Season;
  banner?: { title: string; image: string; description: string };
  codexHubEntries: CollectionMetric[];
  homepageMetrics: CollectionMetric[];
  announcement: typeof announcement;
  birthdays: { name: string; npcId: number; avatar: string; month: number; day: number }[];
  meta: { counts: { achievementTiers: number } };
  activities: Activity[];
  milestones?: { id: string; title: string; date: string; color?: string; desc?: string }[];
  redeemGuide?: { region: string; steps?: string; pc?: string; touch?: string }[];
  codes: Code[];
  updatedAt: string;
}

export interface Season {
  name: string;
  subtitle: string;
  chapters: {
    id: number; title: string; summary: string; volume: string; taskCount: number;
    photoImage: string | null; cardImage: string | null;
  }[];
}

function collectionIds(metric: CollectionMetric) {
  const marked = new Set(state.collected[metric.key]);
  if (!metric.ids) return marked;
  for (const [id, key, alias] of JSON.parse(metric.aliases ?? "[]") as [string | number, string, string | number][]) {
    if (state.collected[key]?.includes(String(alias))) marked.add(String(id));
  }
  return new Set(metric.ids.split(",").filter(id => marked.has(id)));
}

export function collectionProgress(metric: CollectionMetric) {
  return collectionIds(metric).size;
}

export function collectionScore(metric: CollectionMetric) {
  const scores = JSON.parse(metric.scores ?? "{}") as Record<string, number | number[] | undefined>;
  let total = 0;
  for (const id of collectionIds(metric)) {
    const points = scores[id];
    total += Array.isArray(points) ? points[effectiveCreatureStar(true, state.creatureStars[id]) - 1] ?? 0 : points ?? 0;
  }
  return total;
}

export function isCurrent({ startTime, endTime }: Activity | Code, now: number) {
  return (!startTime || Date.parse(startTime) <= now) && (!endTime || Date.parse(endTime) >= now);
}

export function gameDate(time: string) {
  return time.slice(0, 16).replace("T", " ");
}

export function gameClock(date: Date) {
  const hour = date.getHours();
  return {
    time: [hour, date.getMinutes()].map(value => String(value).padStart(2, "0")).join(":"),
    period: hour >= 6 && hour < 18 ? "白天" : "夜晚",
    season: ["冬季", "春季", "夏季", "秋季"][Math.floor(((date.getMonth() + 1) % 12) / 3)],
  };
}
