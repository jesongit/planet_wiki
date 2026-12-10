interface NeighborEncounter {
  area: string;
  islandId?: number;
}

// 国服 D1774107 ed.obb 表 666 字段 4 关联表 665 的区域名。
// 字段 3 的邂逅岛屿还需与表 667 场景和 Unity 的「初见」场景名核对。
const hexia = "禾夏H83区";
const snowyHexia = "沐雪季·禾夏H84区";
const tafa = "塔法T31区";

export const neighborEncounters: Partial<Record<number, NeighborEncounter>> = {
  11: { area: hexia, islandId: 131 },
  12: { area: snowyHexia, islandId: 81 },
  1008: { area: snowyHexia, islandId: 113 },
  1009: { area: hexia, islandId: 76 },
  1010: { area: hexia },
  1011: { area: hexia, islandId: 79 },
  1013: { area: tafa, islandId: 83 },
  1017: { area: tafa, islandId: 114 },
  1018: { area: tafa, islandId: 132 },
  1019: { area: snowyHexia, islandId: 133 },
};
