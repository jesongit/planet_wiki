const cropQualityByRank = {
  inferior: { tier: "white", label: "次品" },
  normal: { tier: "green", label: "常规" },
  top: { tier: "gold", label: "果王" },
} as const;

export function cropQuality({ rankCode, formCode }: { rankCode?: string; formCode?: string }) {
  // The client uses the same crop rank for giant and alien forms.
  if (rankCode === "rare") {
    if (formCode === "giant") return { tier: "blue", label: "丰硕" } as const;
    if (formCode === "alien") return { tier: "purple", label: "奇异" } as const;
  }
  if (rankCode === "inferior" || rankCode === "normal" || rankCode === "top") {
    return cropQualityByRank[rankCode];
  }
}

const recipeQualities = {
  0: { tier: "white", label: "白色" },
  1: { tier: "white", label: "白色" },
  2: { tier: "purple", label: "紫色" },
  3: { tier: "gold", label: "金色" },
} as const;

export function recipeQuality(rank?: number) {
  if (rank === 0 || rank === 1 || rank === 2 || rank === 3) return recipeQualities[rank];
}

const itemQualities = {
  0: { tier: "white", label: "白色" },
  1: { tier: "blue", label: "蓝色" },
  2: { tier: "purple", label: "紫色" },
  3: { tier: "gold", label: "金色" },
  4: { tier: "prismatic", label: "幻彩" },
} as const;

export function itemQuality(rank?: number) {
  if (rank === 0 || rank === 1 || rank === 2 || rank === 3 || rank === 4) return itemQualities[rank];
}
