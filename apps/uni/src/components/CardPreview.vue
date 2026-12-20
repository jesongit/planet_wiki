<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import WikiButton from './WikiButton.vue';
import RelatedItemCard from './RelatedItemCard.vue';
import RecipeCard from './RecipeCard.vue';
import { recipeTarget } from '../shared/card-preview';
import { loadVersionedData } from '../shared/data';
import { linkFeasts } from '../../../../src/lib/cooking-relations';
import { recipeIngredients } from '../shared/cooking-calculator';
import type { CookingData, CookingPrices, Recipe } from '../shared/cooking';
import { isCollected, state } from '../shared/journal';
import { effectiveCookingStar } from '../../../../src/lib/journal-backup';
import { estimateCookingValue } from '../../../../src/lib/cooking-value';

const props = defineProps<{ href: string; back?: boolean }>();
defineEmits<{ close: []; return: [] }>();
const id = recipeTarget(props.href);
const recipe = shallowRef<ReturnType<typeof linkFeasts<Recipe>>[number]>();
const prices = shallowRef<CookingPrices>();
const choices = ref<Record<number, number>>({});
const status = ref('正在读取菜谱…');
const star = computed(() => effectiveCookingStar(isCollected('cooking', id), state.cookingStars[id]) || 1);
const groups = computed(() => recipe.value ? recipeIngredients(recipe.value, prices.value, choices.value) : []);
const estimate = computed(() => {
  const bonus = prices.value?.proficiencyBonuses[star.value - 1];
  if (bonus !== undefined) return estimateCookingValue(recipe.value?.baseStamina?.points, groups.value.map(slot => slot.current), bonus);
});
if (id) {
  loadVersionedData<CookingData>('cooking').then(data => {
    recipe.value = linkFeasts(data.recipes).find(row => row.id === id);
    if (!recipe.value) status.value = '未找到对应菜谱';
  }).catch(() => { status.value = '菜谱加载失败，请稍后重试'; });
  loadVersionedData<CookingPrices>('cookingValue').then(data => {
    if (data.ingredientBuyback) prices.value = data;
  }).catch(() => { /* 估价不可用时仍可查配方 */ });
}
</script>

<template>
  <view class="card-preview">
    <view class="preview-actions">
      <WikiButton v-if="back" class="filter-quick-link" @click="$emit('return')">‹ 返回</WikiButton>
      <WikiButton class="icon-btn" aria-label="关闭图鉴卡片" @click="$emit('close')">✕</WikiButton>
    </view>
    <RelatedItemCard v-if="!id" :href="href" />
    <view v-else-if="recipe" class="compact-grid cooking-grid">
      <RecipeCard :recipe="recipe" preview :star="star" :groups="groups" :estimate="estimate"
        @choose="(slot, index) => choices[slot] = index" />
    </view>
    <text v-else class="wiki-muted">{{ status }}</text>
  </view>
</template>

<style scoped>
.card-preview { padding: 8px 12px 12px; }
.preview-actions { display: flex; align-items: center; margin-bottom: 4px; }
.preview-actions .icon-btn { margin: 0 0 0 auto; }
</style>
