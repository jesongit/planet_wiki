const qualities = [
  { code: "white", label: "白色" },
  { code: "blue", label: "蓝色" },
  { code: "purple", label: "紫色" },
  { code: "gold", label: "金色" },
] as const;

export function flowerQuality(rank: unknown): (typeof qualities)[number] | undefined {
  if (typeof rank !== "number" || !Number.isInteger(rank) || rank < 0 || rank >= qualities.length) return;
  return qualities[rank];
}
