<script setup lang="ts">
import { computed } from 'vue';
import { type estimateCookingValue, formatCookingPrice, formatCookingProfit } from '../../../../src/lib/cooking-value';
import type { recipeIngredients } from '../shared/cooking-calculator';
import type { Recipe } from '../shared/cooking';
import { asset } from '../shared/assets';
import IndexPicker from './IndexPicker.vue';
import WikiImage from './WikiImage.vue';

const props = defineProps<{
  recipe: Recipe & { feastCategory?: string }; star: number;
  groups: ReturnType<typeof recipeIngredients>; estimate?: ReturnType<typeof estimateCookingValue>;
}>();
defineEmits<{ choose: [slot: number, index: number] }>();
const coin = asset('standalone/58952.png');
const requirements = computed(() => {
  const { summary, feastCategory } = props.recipe;
  if (summary) return summary.replace(/ ×/g, '×').split('；');
  return [feastCategory ? `${feastCategory}类盛宴 · 暂无固定配方资料` : '自定义食材探索'];
});
const ingredients = computed(() => props.groups.map(group => ({
  ...group,
  labels: group.options.map(item => {
    // #ifdef H5
    return item.name;
    // #endif
    // #ifndef H5
    return item.name + ' · ' + (item.price ?? '未知');
    // #endif
  }),
})));
</script>

<template>
  <view class="recipe-slots">
    <view class="recipe-metrics" aria-live="polite" :aria-label="'按' + star + '星熟练度估算'">
      <view class="metric kv-item"><text class="kv-label">售价</text><strong>{{ estimate ? formatCookingPrice(estimate.price) : '—' }}</strong></view>
      <view class="metric kv-item"><text class="kv-label">利润</text><strong :class="estimate && (estimate.profit < 0 ? 'loss' : 'gain')">{{ estimate ? formatCookingProfit(estimate.profit) : '—' }}</strong></view>
      <view class="metric kv-item"><text class="kv-label">每点力气</text><strong>{{ estimate?.coinsPerStamina === undefined ? '—' : formatCookingPrice(estimate.coinsPerStamina) }}</strong></view>
    </view>
    <view class="recipe-summary" :title="recipe.summary">
      <text v-for="(rule, index) in requirements" :key="index">{{ rule }}</text>
    </view>
    <view v-if="ingredients.length" class="ingredient-list">
      <view v-for="slot in ingredients" :key="slot.slot" class="cooking-ingredient">
        <WikiImage v-if="slot.current?.icon" class="ingredient-image" loading="lazy" :src="asset(slot.current.icon)" alt="" mode="aspectFit" />
        <IndexPicker v-if="slot.current" :label="recipe.name + ' 第' + slot.slot + '格 ' + slot.rule" :options="slot.labels"
          :disabled="slot.fixed || slot.options.length <= 1" :display-text="slot.current.name" :model-value="slot.index"
          @update:model-value="$emit('choose', slot.slot, $event)" />
        <text v-else>食材待确认</text>
        <view v-if="slot.current" class="ingredient-price" aria-label="食材单价">
          <WikiImage v-if="slot.current.price !== undefined" class="slot-coin" :src="coin" alt="" />
          {{ slot.current.price === undefined ? '—' : formatCookingPrice(slot.current.price) }}
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped>
.recipe-slots { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; min-width: 0; font-size: 12px; line-height: 1.5; color: var(--ink-2); font-variant-numeric: tabular-nums; }
.recipe-summary { flex-wrap: wrap; overflow-wrap: anywhere; }
.recipe-metrics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin: 4px 0; }
.metric { display: flex; flex-direction: column; padding: 8px 10px; overflow-wrap: anywhere; }
.metric strong { color: var(--ink); font-size: 14px; }
.metric .gain { color: var(--green-dark); }
.metric .loss { color: var(--coral-ink); }
.recipe-summary { display: flex; gap: 5px; color: var(--ink); }
.ingredient-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.cooking-ingredient { display: flex; align-items: center; gap: 3px; min-width: 0; min-height: 34px; padding: 0 7px; border-radius: var(--radius-pill); color: var(--ink); background: var(--paper-soft); box-shadow: inset 0 0 0 1.5px var(--line-soft); }
.cooking-ingredient:focus-within { background: var(--paper-card); box-shadow: inset 0 0 0 2px var(--yellow-hover); }
.ingredient-image { width: 20px; height: 20px; flex: none; }
.cooking-ingredient :deep(.market-input), .cooking-ingredient :deep(.native-picker) { flex: 1; min-width: 0; width: 0; height: 34px; padding: 0; border: 0; background: transparent; box-shadow: none; color: inherit; font-size: inherit; text-overflow: ellipsis; appearance: auto; cursor: pointer; }
.cooking-ingredient :deep(.market-input:disabled) { appearance: none; opacity: 1; cursor: default; }
.ingredient-price { display: flex; align-items: center; gap: 2px; margin-left: auto; color: var(--ink-2); white-space: nowrap; }
.slot-coin { width: 14px; height: 14px; }
@media (max-width: 440px) {
  .ingredient-list { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 360px) {
  .metric strong { font-size: 12px; }
  .recipe-summary { font-size: 11px; }
  .cooking-ingredient { padding: 0 5px; gap: 2px; }
}
/* #ifndef H5 */
.ingredient-list { grid-template-columns: minmax(0, 1fr); }
.cooking-ingredient { min-height: 40px; padding: 0 10px; gap: 8px; font-size: 14px; }
/* #endif */
</style>
