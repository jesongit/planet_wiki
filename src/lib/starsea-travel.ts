export interface IslandResource {
  id?: number;
  name: string;
  icon?: string;
  href?: string;
  detail?: string;
  quantity?: number;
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

export const starseaMapPath = "/starsea-travel/";
export const starseaListPath = "/starsea-travel/islands/";
export const starseaIslandHref = (id: number) => `${starseaListPath}#island-${id}`;
