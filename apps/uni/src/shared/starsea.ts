import type { IslandResource, IslandResources, StarseaMap } from "../../../../src/lib/starsea-travel";

export interface TravelIsland {
  id: number;
  name: string;
  nameEn: string;
  region: string;
  zone?: string;
  islandType?: string;
  themeRaw?: string;
  mapped: boolean;
  resources?: IslandResources;
}

export interface TravelData {
  islands: TravelIsland[];
  maps: {
    id: string;
    name: string;
    background: NonNullable<StarseaMap["background"]>;
    points: { id: number; name: string; x: number; y: number; icon: string; unlockVisits?: 0 | 8 }[];
    encounters: { neighborId: number; neighbor: string; island: string; note?: string }[];
  }[];
  seeds: (IslandResource & { islandId: number; island: string; source: string })[];
}
