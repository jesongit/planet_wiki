export interface IslandResource {
  id?: number;
  name: string;
  icon?: string;
  href?: string;
  detail?: string;
  quantity?: number;
  referenceOnly?: boolean;
  tier?: string;
  specialty?: string;
  markKind?: 'creatures' | 'flowers' | 'crop-variants' | 'codex' | 'gathering' | 'design-cards';
  plantId?: number;
}

export const islandResourceGroups = [
  ["flowers", "星海花"],
  ["plants", "树木与作物"],
  ["creatures", "生物"],
  ["other", "其他资源"],
  ["abundanceChest", "丰饶宝箱"],
] as const;

export const islandResourceColors = { flowers: "pink", plants: "green", creatures: "blue", other: "purple", abundanceChest: "gold" };

export type IslandResources = {
  id: number;
  name: string;
  region?: string;
} & Partial<Record<(typeof islandResourceGroups)[number][0], IslandResource[]>>;

export interface StarseaMap {
  id: string;
  name: string;
  background: { src: string; width: number; height: number; source: string } | null;
  islands: { id: number; name: string; x: number | null; y: number | null; icon?: string; unlockVisits?: 0 | 8 }[];
  encounters?: { neighborId: number; islandId: number; note?: string }[];
  geometrySource: "official" | "screenshot-approximation" | null;
  sourceHref?: string;
  sourceNote?: string;
}

// 表 667 的开放条件按本星域已探索的岛屿数计算。参见 https://www.9game.cn/xingbugudi/12269056.html 玩法要点第 3 条。
export function islandUnlockHint(unlockVisits?: number) {
  if (unlockVisits === 0) return "本星域初始开放";
  return (unlockVisits ?? 0) > 0 ? `探索完本星域最初开放的 ${unlockVisits} 座岛后解锁` : "";
}

export const islandUnlockLegend = "★ 标记的岛屿需探索完本星域的初始岛屿后解锁。";

export const starseaMapPath = "/starsea-travel/";
export const starseaListPath = "/starsea-travel/islands/";
export const starseaIslandHref = (id: number) => `${starseaListPath}#island-${id}`;
