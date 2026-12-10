import { itemQuality } from "./catalog-quality";
import { codexSuiteId } from "./codex-order";
import { cookingCategoryOrder } from "./filter-config";
import type { load } from "./wiki";

type Recipe = ReturnType<typeof load<"cooking">>[number];

// 菜式筛选沿用图鉴套组（95200–95209）的分类。
const categoryBySuite = new Map(cookingCategoryOrder.map((category, index) => [95200 + index, category]));

export function cookingInfo(recipe: Recipe) {
  const category = categoryBySuite.get(codexSuiteId(recipe.productId) ?? 0)
    ?? cookingCategoryOrder.find((tag) => recipe.dishTags.includes(tag));
  const quality = itemQuality(recipe.productQualityRank);
  const stamina = recipe.baseStamina?.points;
  const effects = [...new Set(recipe.effects.map(({ name }) => name.trim()).filter(Boolean))];
  const facets = {
    quality: quality?.label,
    tier: quality?.tier,
    appliance: recipe.appliance,
    dishTags: category,
    stamina: stamina === undefined ? undefined : String(stamina),
    effects: [...new Set(effects.map((name) => name.split(/\s+/)[0]))].join("、") || "无效果",
    clientTierCn: recipe.clientTierCn,
  };
  return {
    facets,
    quality,
    stamina,
    effects,
    dishStyles: recipe.dishTags.length ? recipe.dishTags.join("、") : category,
    attributes: {
      "data-id": recipe.id,
      "data-search-ids": recipe.productId,
      "data-name": recipe.name,
      "data-en": [recipe.en, ...recipe.nameVariants.map(({ name }) => name)].join(" "),
      "data-quality": facets.quality,
      "data-appliance": facets.appliance,
      "data-dish-tags": facets.dishTags,
      "data-stamina": facets.stamina,
      "data-effects": facets.effects,
      "data-client-tier-cn": facets.clientTierCn,
    },
  };
}

export function cookingRewardSource(recipe: Recipe) {
  const names = [...new Set(recipe.rewardGroups.map((group) =>
    group["配置备注原文"].replace(/_\d+$/, "").trim(),
  ))].filter((name) => name && name !== "菜谱" && name !== "食谱");
  return names.length ? `奖励来源：${names.join("、")}` : recipe.obtain;
}
