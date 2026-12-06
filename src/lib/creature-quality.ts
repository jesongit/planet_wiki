const creatureQualities = {
  0: { tier: "white", label: "白色" },
  2: { tier: "purple", label: "紫色" },
  3: { tier: "gold", label: "金色" },
} as const;

export function creatureQuality(scores: { dataRevision: number; rank?: number } | undefined) {
  // 同版物种积分数据中的 rank 来自槽 334 F15，缺省为 0。
  const rank = scores?.rank;
  if (scores?.dataRevision !== 1749617 || (rank !== 0 && rank !== 2 && rank !== 3)) return undefined;
  return creatureQualities[rank];
}
