<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import WikiButton from './WikiButton.vue';
import WikiDialog from './WikiDialog.vue';
import WikiLink from './WikiLink.vue';
import SearchField from './SearchField.vue';
import { catalogError, loadVersionedData } from '../shared/data';
import WikiImage from './WikiImage.vue';
import WikiIcon from './WikiIcon.vue';
import { asset } from '../shared/assets';
import { findItems, linkedUses, useIcon, useItemId, type UseData } from '../shared/item-uses';

const props = defineProps<{ id: number }>();
const emit = defineEmits<{ close: []; result: [id: number] }>();
const data = shallowRef<UseData>();
const error = ref('');
const keyword = ref('');
const selected = ref('');
const limit = ref(12);
const recipeLimit = ref(12);
const furnitureLimit = ref(12);
const group = ref<'all' | 'recipes' | 'furniture'>('all');
const choices = computed(() => data.value && !selected.value ? findItems(data.value, keyword.value) : []);
const activeId = computed(() => {
  if (selected.value) return selected.value;
  const text = keyword.value.trim().replace(/^#\s*/, '');
  const exact = choices.value.filter(row => row.id === text || row.name === text);
  return exact.length === 1 ? exact[0].id : '';
});
const result = computed(() => data.value && activeId.value ? linkedUses(data.value, activeId.value) : undefined);
// 只解析首屏和已展开条目的图标。离线或未知版本仍可通过文字使用全部功能。
const failed = ref<string[]>([]);
function picture(id: string) {
  const path = data.value && useIcon(data.value, id);
  return path && !failed.value.includes(id) ? asset(path) : undefined;
}
const cover = computed(() => result.value && picture(activeId.value));
const suggestions = computed(() => choices.value.filter(item => item.id !== activeId.value));
const options = computed(() => suggestions.value.slice(0, limit.value).map(row => ({ ...row, icon: picture(row.id) })));
const recipes = computed(() => result.value?.recipes.slice(0, recipeLimit.value).map(row => ({ ...row, icon: picture(row.key) })));
const furniture = computed(() => result.value?.furniture.slice(0, furnitureLimit.value).map(row => ({ ...row, icon: picture(row.key) })));
// 搜索或选择只更新分享目标，避免父页改写初始 id 后重置输入。
watch(() => result.value ? Number(activeId.value) : 0, id => emit('result', id), { flush: 'sync' });
function search(text = '') {
  selected.value = '';
  keyword.value = text;
  limit.value = 12;
}
function select(id: string) {
  selected.value = id;
  keyword.value = '';
}
watch(() => props.id, value => {
  const id = useItemId(value);
  if (id > 0) select(String(id));
  else search();
}, { immediate: true });
watch(activeId, () => {
  recipeLimit.value = furnitureLimit.value = 12;
  group.value = 'all';
});
async function load() {
  error.value = '';
  try { data.value = await loadVersionedData<UseData>('fieldUses'); }
  catch (reason) { error.value = catalogError(reason, '物品用途读取失败'); }
}
void load();
</script>

<template>
  <WikiDialog panel="item-uses" title="物品用途" @close="emit('close')">
    <view class="journal-panel item-uses-panel">
      <view class="journal-panel-header">
        <view class="uses-cover">
          <WikiImage v-if="cover" :src="cover" class="wiki-thumb uses-image" alt="" @error="failed.push(activeId)" />
          <WikiIcon v-else name="materials" />
        </view>
        <view class="journal-panel-title-wrap">
          <view class="journal-panel-title-row"><h2>{{ result ? result.name + '的用途' : '物品用途' }}</h2></view>
          <view v-if="result" class="journal-panel-hint">{{ result.summary }}</view>
        </view>
        <WikiButton v-if="selected && result" class="icon-btn" title="搜索其他物品" aria-label="搜索其他物品" @click="search()"><WikiIcon name="search" /></WikiButton>
        <WikiButton class="icon-btn" title="关闭物品用途" aria-label="关闭物品用途" @click="emit('close')">✕</WikiButton>
      </view>
      <view v-if="error" class="uses-note" role="alert">{{ error }} <WikiButton class="filter-quick-link" @click="load">重试</WikiButton></view>
      <text v-else-if="!data" class="uses-note" role="status">正在读取物品用途…</text>
      <template v-else>
        <SearchField v-if="!selected" label="搜索食材或材料" placeholder="搜索食材或材料" clearable clear-icon
          :model-value="keyword" @update:model-value="search" @submit="search" />
        <view v-if="result && result.recipes.length && result.furniture.length" class="uses-tabs">
          <WikiButton class="filter-pill" :class="{ active: group === 'all' }" :aria-pressed="group === 'all'" @click="group = 'all'">全部</WikiButton>
          <WikiButton class="filter-pill" :class="{ active: group === 'recipes' }" :aria-pressed="group === 'recipes'" @click="group = 'recipes'">菜谱 {{ result.recipes.length }}</WikiButton>
          <WikiButton class="filter-pill" :class="{ active: group === 'furniture' }" :aria-pressed="group === 'furniture'" @click="group = 'furniture'">家具 {{ result.furniture.length }}</WikiButton>
        </view>
        <view :key="selected + ':' + keyword + ':' + group" class="uses-scroll">
          <view v-if="suggestions.length" class="uses-section">
            <view class="uses-heading"><strong>{{ result ? '相近物品' : '选择物品' }}</strong><text>{{ suggestions.length }} 种</text></view>
            <view class="uses-options">
              <WikiButton v-for="item in options" :key="item.id" class="uses-choice" @click="select(item.id)">
                <WikiImage v-if="item.icon" :src="item.icon" class="pill-icon uses-image" alt="" loading="lazy" @error="failed.push(item.id)" />
                <text>{{ item.name }}</text><text v-if="item.status" class="uses-badge">{{ item.status }}</text>
              </WikiButton>
            </view>
            <WikiButton v-if="suggestions.length > limit" class="filter-quick-link uses-more" @click="limit += 24">更多物品 · 还剩 {{ suggestions.length - limit }} 种</WikiButton>
          </view>
          <template v-if="result">
            <text v-if="result.status" class="uses-note">{{ result.status === '候选' ? '候选材料，实际获取方式请以游戏为准。' : '物品来源尚未核实。' }}</text>
            <view v-if="result.recipes.length && group !== 'furniture'" class="uses-section">
              <view class="uses-heading"><WikiIcon name="cooking" /><strong>烹饪用途</strong><text v-if="result.hasOptions">任选槽可替换同类食材</text></view>
              <WikiLink v-for="recipe in recipes" :key="recipe.key" :href="recipe.href" class="uses-target" @follow="emit('close')">
                <WikiImage v-if="recipe.icon" :src="recipe.icon" class="wiki-thumb uses-image" alt="" loading="lazy" @error="failed.push(recipe.key)" />
                <view class="uses-main">
                  <view class="uses-name"><strong>{{ recipe.name }}</strong><text v-if="!recipe.inHomepageCodex" class="uses-badge">手账外</text></view>
                  <view v-for="slot in recipe.slots" :key="slot.number" class="uses-slot">
                    <text class="uses-number">槽 {{ slot.number }}</text>
                    <text class="uses-kind" :class="{ fixed: slot.fixed }">{{ slot.fixed ? '指定' : '任选' }}</text>
                    <text class="uses-label">{{ slot.label }}</text><text class="uses-qty">×{{ slot.qty }}</text>
                  </view>
                </view>
                <text class="uses-arrow" aria-hidden="true">›</text>
              </WikiLink>
              <WikiButton v-if="result.recipes.length > recipeLimit" class="filter-quick-link uses-more" @click="recipeLimit += 12">再看 {{ Math.min(12, result.recipes.length - recipeLimit) }} 道菜 · 还剩 {{ result.recipes.length - recipeLimit }} 道</WikiButton>
            </view>
            <view v-if="result.furniture.length && group !== 'recipes'" class="uses-section">
              <view class="uses-heading"><WikiIcon name="furniture" /><strong>制作家具</strong><text>每件所需数量</text></view>
              <WikiLink v-for="target in furniture" :key="target.key" :href="target.href" class="uses-target" @follow="emit('close')">
                <WikiImage v-if="target.icon" :src="target.icon" class="wiki-thumb uses-image" alt="" loading="lazy" @error="failed.push(target.key)" />
                <view class="uses-main uses-name"><strong>{{ target.name }}</strong><text v-if="!target.inHomepageCodex" class="uses-badge">手账外</text></view>
                <text class="uses-qty">×{{ target.qty }}</text><text class="uses-arrow" aria-hidden="true">›</text>
              </WikiLink>
              <WikiButton v-if="result.furniture.length > furnitureLimit" class="filter-quick-link uses-more" @click="furnitureLimit += 12">继续查看 · 还剩 {{ result.furniture.length - furnitureLimit }} 件</WikiButton>
            </view>
            <text v-if="(group !== 'recipes' && result.outside) || (group !== 'furniture' && result.hasOutsideRecipe)" class="uses-note">标有“手账外”的成品不计入首页进度。</text>
          </template>
          <view v-else-if="!choices.length" class="uses-note" role="status">
            暂无可核实的烹饪或家具用途，试试其他物品。
            <WikiButton v-if="selected" class="filter-quick-link uses-more" @click="search()">搜索其他物品</WikiButton>
          </view>
        </view>
      </template>
    </view>
  </WikiDialog>
</template>

<style scoped>
.item-uses-panel { display: flex; flex-direction: column; box-sizing: border-box; max-height: 84vh; gap: 10px; padding: 16px; color: var(--ink); font-size: 14px; line-height: 1.45; text-align: left; white-space: normal; }
.item-uses-panel .journal-panel-header { align-items: center; gap: 8px; padding-bottom: 10px; }
.item-uses-panel .journal-panel-title-wrap, .uses-main, .uses-label { flex: 1; min-width: 0; }
.item-uses-panel .journal-panel-title-row h2 { font-size: 17px; line-height: 1.3; }
.item-uses-panel .journal-panel-hint, .uses-note { font-size: 12px; color: var(--ink-2); }
.uses-cover, .uses-target .uses-image { flex: none; display: flex; align-items: center; justify-content: center; box-sizing: border-box; border-radius: 50%; width: 38px; height: 38px; padding: 3px; background: var(--paper-card); }
.uses-cover { width: 44px; height: 44px; background: var(--yellow-soft); border: 1px solid var(--note-yellow-deep); }
.uses-image { width: 100%; height: 100%; object-fit: contain; }
.uses-tabs, .uses-options, .uses-name, .uses-heading, .uses-slot { display: flex; align-items: center; gap: 5px; }
.uses-tabs .filter-pill { flex: 1; justify-content: center; }
.uses-scroll { min-height: 0; overflow-y: auto; overscroll-behavior: contain; scroll-padding: 3px; }
.uses-section { display: grid; grid-template-columns: minmax(0, 1fr); gap: 5px; }
.uses-section + .uses-section, .uses-note + .uses-section, .uses-section + .uses-note { margin-top: 10px; }
.uses-note { display: block; }
.uses-heading { color: var(--ink-2); font-size: 12px; padding: 1px 3px 3px; flex-wrap: wrap; }
.uses-heading strong { color: var(--ink); font-size: 14px; margin-right: auto; }
.uses-options, .uses-name { flex-wrap: wrap; }
.uses-choice, .uses-target { display: flex; min-width: 0; align-items: center; box-sizing: border-box; background: var(--paper-soft); color: var(--ink); border-radius: 14px; text-decoration: none; padding: 7px 10px; gap: 8px; }
.uses-options .uses-choice { max-width: 100%; flex: none; margin: 0; width: auto; font-size: 13px; font-weight: 600; line-height: 1.4; min-height: 38px; border: 0; border-radius: 18px; gap: 4px; }
.uses-choice .uses-image { flex: none; width: 23px; height: 23px; }
.uses-choice::after { border: 0; }
.uses-target:hover, .uses-choice:hover { background: var(--paper-warm); }
.uses-target:focus-visible, .uses-choice:focus-visible { outline: 2px solid var(--blue-ink); outline-offset: -2px; }
.uses-arrow { flex: none; font-size: 20px; color: var(--ink-2); line-height: 1; }
.uses-slot { margin-top: 3px; font-size: 12px; color: var(--ink-2); }
.uses-number, .uses-qty, .uses-kind, .uses-badge { flex: none; white-space: nowrap; }
.uses-qty { font-size: 13px; color: var(--ink); font-weight: 800; font-variant-numeric: tabular-nums; }
.uses-kind, .uses-badge { background: var(--green-soft); color: var(--green-dark); padding: 1px 5px; border-radius: 7px; font-size: 11px; font-weight: 700; }
.uses-kind.fixed { color: var(--blue-ink); background: var(--blue-soft); }
.uses-badge { color: var(--purple-ink); background: var(--purple-soft); }
.item-uses-panel .uses-more { justify-self: center; min-height: 34px; margin: 4px auto; }
@media (max-width: 390px) {
  .item-uses-panel { padding: 12px; gap: 8px; }
  .item-uses-panel .journal-panel-header, .uses-target { gap: 6px; }
  .item-uses-panel .journal-panel-title-row h2 { font-size: 16px; }
  .uses-cover { width: 36px; height: 36px; }
  .uses-target { padding: 7px; }
  .uses-target .uses-image { width: 32px; height: 32px; }
}
</style>
