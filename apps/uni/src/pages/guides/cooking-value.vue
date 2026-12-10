<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { estimateCookingValue, formatCookingPrice, formatCookingProfit } from "../../../../../src/lib/cooking-value";
import { effectiveCookingStar } from "../../../../../src/lib/journal-backup";
import CatalogCard from "../../components/CatalogCard.vue";
import CookingStars from "../../components/CookingStars.vue";
import FilterPicker from "../../components/FilterPicker.vue";
import WikiPager from "../../components/WikiPager.vue";
import WikiShell from "../../components/WikiShell.vue";
import type { CookingData, CookingPrices } from "../../shared/cooking";
import { loadVersionedData } from "../../shared/data";
import { isCollected, state } from "../../shared/journal";
import { pageOptions } from "../../shared/routes";
import { matchesTerms, searchTerms } from "../../shared/search";

const rows = ref<{ id: number; name: string; en: string; productId: number; icon: string; category?: string; appliance: string;
  stamina?: number; slots: { slot: number; rule: string; options: { itemId: number; name: string; cost?: number }[] }[] }[]>([]);
const bonuses = ref<number[]>([]);
const selected = reactive<Record<string, number>>({});
const page = ref(1);
const size = 24;
const keyword = ref("");
const category = ref("");
const appliance = ref("");
const order = ref("");
const status = ref("正在读取菜谱…");
const categories = computed(() => [...new Set(rows.value.flatMap(row => row.category ?? []))]);
const appliances = computed(() => [...new Set(rows.value.map(row => row.appliance).filter(Boolean))]);
const results = computed(() => {
  const terms = searchTerms(keyword.value);
  return rows.value.filter(row => matchesTerms(terms, row.name, row.en, row.id, row.productId)
    && (!category.value || row.category === category.value) && (!appliance.value || row.appliance === appliance.value))
    .map(row => {
      const star = effectiveCookingStar(isCollected("cooking", row.id), state.cookingStars[row.id]) || 1;
      return { ...row, estimate: estimateCookingValue(row.stamina, row.slots.map(slot =>
        slot.options[selected[row.id + ':' + slot.slot] ?? 0]?.cost), bonuses.value[star - 1]) };
    }).sort((a, b) => order.value === "卖出收益" ? (b.estimate?.profit ?? -Infinity) - (a.estimate?.profit ?? -Infinity)
      : order.value === "每点体力价值" ? (b.estimate?.coinsPerStamina ?? -Infinity) - (a.estimate?.coinsPerStamina ?? -Infinity) : 0);
});
watch([keyword, category, appliance, order], () => { page.value = 1; });

onLoad(async options => {
  keyword.value = pageOptions(options).q ?? "";
  await Promise.all([loadVersionedData<CookingData>("cooking"), loadVersionedData<CookingPrices>("cookingValue")])
    .then(([{ recipes }, { ingredientPrices, proficiencyBonuses }]) => {
      bonuses.value = proficiencyBonuses;
      rows.value = recipes.map(({ id, name, en, productId, icon, category, appliance, baseStamina, ingredients }) => ({
        id, name, en, productId, icon, category, appliance, stamina: baseStamina?.points,
        slots: ingredients.map(({ slot, rule, qty, defaultId, options }) => ({
          slot, rule, options: options.filter(({ itemId }) => itemId !== 48004 && itemId !== 48005).map(({ itemId, name }) => ({
            itemId, name, cost: ingredientPrices[itemId] === undefined ? undefined : ingredientPrices[itemId] * qty,
          })).sort((a, b) => (a.cost ?? Infinity) - (b.cost ?? Infinity) ||
            Number(b.itemId === defaultId) - Number(a.itemId === defaultId) || a.itemId - b.itemId),
        })),
      }));
      status.value = "";
    }, () => { status.value = "菜价数据加载失败"; });
});
</script>

<template>
  <WikiShell active="/guides/cooking-value/">
    <view class="wiki-stack">
      <h1 class="sr-only">菜价计算</h1>
      <view class="toolbar filter-panel">
        <view class="filter-search-row">
          <view class="filter-search-box"><input v-model="keyword" class="input-box" placeholder="搜索菜名或编号" /></view>
          <text class="count-badge">{{ status || '共 ' + results.length + ' 道菜谱' }}</text>
        </view>
        <view class="wiki-row">
          <FilterPicker v-model="category" label="菜式" :options="categories" />
          <FilterPicker v-model="appliance" label="厨具" :options="appliances" />
          <FilterPicker v-model="order" label="排序" :options="['卖出收益', '每点体力价值']" />
        </view>
      </view>
      <view class="grid compact-grid">
        <CatalogCard v-for="row in results.slice((page - 1) * size, page * size)" :key="row.id" :name="row.name"
          :icon="row.icon" :href="'/cooking/#recipe-' + row.id" :sub="row.appliance">
          <view class="value-controls">
            <CookingStars :id="row.id" />
            <view v-for="slot in row.slots" :key="slot.slot" class="wiki-spec">
              <text>{{ slot.rule }}</text>
              <picker v-if="slot.options.length > 1" :range="slot.options.map(option => option.name + ' · ' + (option.cost ?? '未知'))"
                :value="selected[row.id + ':' + slot.slot] ?? 0" @change="selected[row.id + ':' + slot.slot] = Number($event.detail.value)">
                <view class="wiki-button ingredient-price-choice">{{ slot.options[selected[row.id + ':' + slot.slot] ?? 0].name }} ▾</view>
              </picker>
              <text v-else>{{ slot.options[0]?.name ?? '食材待核实' }}</text>
            </view>
            <view v-if="row.estimate" class="wiki-row">
              <text>预计售价 {{ formatCookingPrice(row.estimate.price) }}</text>
              <text>收益 {{ formatCookingProfit(row.estimate.profit) }}</text>
              <text v-if="row.estimate.coinsPerStamina !== undefined">每点体力 {{ formatCookingPrice(row.estimate.coinsPerStamina) }}</text>
            </view>
            <text v-else class="wiki-muted">价格资料不足</text>
          </view>
        </CatalogCard>
      </view>
      <WikiPager :page="page" :pages="Math.ceil(results.length / size)" @change="page = $event" />
    </view>
  </WikiShell>
</template>

<style scoped>
.value-controls { display: grid; gap: 6px; min-width: 0; }
.value-controls .wiki-spec { display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; }
.ingredient-price-choice { max-width: 100%; white-space: normal; padding-block: 2px; }
</style>
