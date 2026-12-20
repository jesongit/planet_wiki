<script setup lang="ts">
import WikiButton from "./WikiButton.vue";
import { itemQuality } from "../../../../src/lib/catalog-quality";
import { formatOptionLabel } from "../../../../src/lib/filter-config";
import { tagTone } from "../../../../src/lib/tag-tones";
import CatalogCard from "./CatalogCard.vue";
import CookingStars from "./CookingStars.vue";
import RatingBadge from "./RatingBadge.vue";
import RecipeSlots from "./RecipeSlots.vue";
import type { Recipe } from '../shared/cooking';
import type { linkFeasts } from '../../../../src/lib/cooking-relations';
import type { estimateCookingValue } from '../../../../src/lib/cooking-value';
import type { recipeIngredients } from '../shared/cooking-calculator';
defineOptions({ options: { virtualHost: true } });
defineProps<{
  recipe: ReturnType<typeof linkFeasts<Recipe>>[number]; star: number; preview?: boolean;
  groups: ReturnType<typeof recipeIngredients>; estimate?: ReturnType<typeof estimateCookingValue>;
}>();
defineEmits<{ choose: [slot: number, index: number]; open: [id: number] }>();
const qualityLabel = (recipe: Recipe) => itemQuality(recipe.productQualityRank)?.label;
const effects = (recipe: Recipe) => [...new Set(recipe.effects.map(({ name }) => name.trim()).filter(Boolean))];
const dishStyles = (recipe: Recipe) => recipe.dishTags?.join("、") || recipe.category;
</script>

<template>
  <CatalogCard class="recipe-card" :name="recipe.name" :icon="recipe.icon"
    :tier="itemQuality(recipe.productQualityRank)?.tier" :tier-label="[recipe.clientTierCn, dishStyles(recipe) || '']">
    <template #head-right><CookingStars :id="recipe.id" :outside-codex="!recipe.inHomepageCodex" /></template>
    <template #icon-badge><RatingBadge kind="cooking" :id="recipe.id" /></template>
    <template #sub>
      <span v-if="recipe.baseStamina" class="tag tag-xs" :class="tagTone('stamina')">{{ recipe.baseStamina.points }} 力气</span>
      <span v-for="effect in effects(recipe)" :key="effect" class="tag tag-xs" :class="tagTone('effects')">{{ effect }}</span>
      <span v-if="recipe.appliance" class="tag tag-xs" :class="tagTone('appliance')">{{ formatOptionLabel('appliance', recipe.appliance) }}</span>
      <span v-if="recipe.dishTagsMeatVeg?.length" class="tag tag-xs" :class="tagTone('dishTagsMeatVeg')">{{ recipe.dishTagsMeatVeg.join('、') }}</span>
      <span v-if="qualityLabel(recipe)" class="tag tag-xs" :class="tagTone('quality')">{{ qualityLabel(recipe) }}</span>
      <span v-if="recipe.taste" class="tag tag-xs" :class="tagTone('taste')">{{ recipe.taste }}</span>
    </template>
    <RecipeSlots :recipe="recipe" :star="star"
      :groups="groups" :estimate="estimate"
      @choose="(slot, index) => $emit('choose', slot, index)" />
    <view v-if="!preview && recipe.advances.length" class="recipe-links">
      <text>进阶物：</text>
      <WikiButton v-for="target in recipe.advances" :key="target.id" class="recipe-target"
        aria-haspopup="dialog" @click="$emit('open', target.id)">{{ target.name }}</WikiButton>
    </view>
    <view v-if="!preview && recipe.origins.length" class="recipe-links">
      <text>进阶来源：</text>
      <WikiButton v-for="target in recipe.origins" :key="target.id" class="recipe-target"
        aria-haspopup="dialog" @click="$emit('open', target.id)">{{ target.name }}</WikiButton>
    </view>
    <text v-if="recipe.source" class="recipe-source">{{ recipe.source }}</text>
  </CatalogCard>
</template>

<style scoped>
.recipe-card :deep(.card-head) { position: relative; }
.recipe-card :deep(.card-head-right) { position: absolute; top: 0; right: 0; }
.recipe-card :deep(.card-title-line) { padding-right: 112px; min-height: 27px; }
.recipe-links { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; font-size: 12px; color: var(--ink-2); }
.recipe-target { margin: 0; padding: 0 7px; min-height: 32px; border: 0; border-radius: var(--radius-pill); color: var(--green-dark); background: var(--paper-soft); font-size: 12px; font-weight: 700; line-height: 1.4; cursor: pointer; }
.recipe-target::after { border: none; }
.recipe-source { margin-top: auto; overflow-wrap: anywhere; color: var(--ink-2); font-size: 12px; }
</style>
