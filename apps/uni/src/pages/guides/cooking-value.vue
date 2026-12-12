<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { estimateCookingValue, formatCookingPrice, formatCookingProfit } from "../../../../../src/lib/cooking-value";
import { effectiveCookingStar } from "../../../../../src/lib/journal-backup";
import { itemQuality } from "../../../../../src/lib/catalog-quality";
// #ifdef H5
import CatalogFilters from "../../components/CatalogFilters.vue";
// #endif
import CatalogCard from "../../components/CatalogCard.vue";
import CookingStars from "../../components/CookingStars.vue";
import FilterPicker from "../../components/FilterPicker.vue";
import SearchField from "../../components/SearchField.vue";
import WikiPager from "../../components/WikiPager.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";
import type { CookingData, CookingPrices, Recipe } from "../../shared/cooking";
import { loadVersionedData } from "../../shared/data";
import { isCollected, state } from "../../shared/journal";
import { pageOptions } from "../../shared/routes";
import { facetMatches } from "../../shared/filters";
import { matchesTerms, searchTerms } from "../../shared/search";

type Slot = { slot: number; rule: string; fixed?: boolean; options: {
  itemId: number; name: string; icon?: string; price?: number; cost?: number;
}[] };
const rows = ref<(Recipe & { slots: Slot[] })[]>([]);
const bonuses = ref<number[]>([]);
const selected = reactive<Record<string, number>>({});
const page = ref(1);
const size = 48;
const keyword = ref("");
const draft = ref(keyword.value);
const category = ref("");
const appliance = ref("");
const order = ref("");
const filters = ref<Record<string, string>>({});
const collectionOptions = { done: "已标记", missing: "未标记" } as const;
const status = ref("正在读取菜谱…");
const categories = computed(() => [...new Set(rows.value.flatMap(row => row.category ?? []))]);
const appliances = computed(() => [...new Set(rows.value.map(row => row.appliance).filter(Boolean))]);
const facets = (row: Recipe) => ({
  quality: itemQuality(row.productQualityRank)?.label, appliance: row.appliance, dishTags: row.category,
  stamina: row.baseStamina && String(row.baseStamina.points),
  effects: [...new Set(row.effects.map(({ name }) => name.trim().split(/\s+/)[0]).filter(Boolean))].join("、") || "无效果",
  clientTierCn: row.clientTierCn,
});
const cards = computed(() => rows.value.map(facets));
const results = computed(() => {
  const terms = searchTerms(keyword.value);
  const { sort, collect, ...dimensions } = filters.value;
  const [field, direction] = (sort ?? "").split(":");
  const metric = ({ estimate }: { estimate: ReturnType<typeof estimateCookingValue> }) =>
    field === "value" ? estimate?.coinsPerStamina : field === "price" ? estimate?.price : estimate?.profit;
  return rows.value.filter(row => {
    const data: Record<string, string | undefined> = facets(row);
    return matchesTerms(terms, row.name, row.en, row.id, row.productId, row.appliance,
      ...row.nameVariants.map(({ name }) => name), ...row.slots.flatMap(slot => slot.options.map(option => option.name)))
      && (!category.value || row.category === category.value) && (!appliance.value || row.appliance === appliance.value)
      && (!collect || facetMatches(collect, isCollected("cooking", row.id) ? "done" : "missing"))
      && Object.entries(dimensions).every(([key, value]) => facetMatches(value, data[key]));
  })
    .map(row => {
      const star = effectiveCookingStar(isCollected("cooking", row.id), state.cookingStars[row.id]) || 1;
      return { ...row, estimate: estimateCookingValue(row.baseStamina?.points, row.slots.map(slot =>
        slot.options[selected[row.id + ':' + slot.slot] ?? 0]?.cost), bonuses.value[star - 1]) };
    }).sort((a, b) => {
      if (field) {
        const left = metric(a);
        const right = metric(b);
        if (left === undefined || right === undefined) return Number(left === undefined) - Number(right === undefined);
        return (left - right) * (direction === "asc" ? 1 : -1);
      }
      if (order.value === "卖出收益") return (b.estimate?.profit ?? -Infinity) - (a.estimate?.profit ?? -Infinity);
      if (order.value === "每点体力价值") return (b.estimate?.coinsPerStamina ?? -Infinity) - (a.estimate?.coinsPerStamina ?? -Infinity);
      return 0;
    });
});
watch([keyword, category, appliance, order, filters], () => { page.value = 1; });
const pages = computed(() => Math.ceil(results.value.length / size));
watch(pages, count => { page.value = Math.min(page.value, Math.max(1, count)); });
const coin = asset("standalone/58952.png");

onLoad(async options => {
  draft.value = keyword.value = pageOptions(options).q ?? "";
  await Promise.all([loadVersionedData<CookingData>("cooking"), loadVersionedData<CookingPrices>("cookingValue")])
    .then(([{ recipes }, { ingredientPrices, proficiencyBonuses }]) => {
      bonuses.value = proficiencyBonuses;
      rows.value = recipes.map(recipe => ({
        ...recipe,
        slots: recipe.ingredients.map(({ slot, rule, qty, defaultId, options, fixed }) => ({
          slot, rule, fixed, options: options.filter(({ itemId }) => itemId !== 48004 && itemId !== 48005).map(({ itemId, name, icon }) => ({
            itemId, name, icon, price: ingredientPrices[itemId], cost: ingredientPrices[itemId] === undefined ? undefined : ingredientPrices[itemId] * qty,
          })).sort((a, b) => (a.cost ?? Infinity) - (b.cost ?? Infinity) ||
            Number(b.itemId === defaultId) - Number(a.itemId === defaultId) || a.itemId - b.itemId),
        })),
      }));
      if (recipes.some(({ id }) => isCollected("cooking", id))) filters.value = { collect: "done" };
      status.value = "";
    }, () => { status.value = "菜价数据加载失败"; });
});
</script>

<template>
  <WikiShell active="/guides/cooking-value/">
    <!-- #ifdef H5 -->
    <h1 class="sr-only">烹饪菜肴</h1>
    <CatalogFilters v-model:query="keyword" v-model:values="filters" kind="cooking-value" :cards="cards" :total="rows.length" :shown="results.length">
      <WikiPager :page="page" :pages="pages" :total="results.length" top @change="page = $event" />
    </CatalogFilters>
    <p v-if="status" class="wiki-muted">{{ status }}</p>
    <section v-else class="cooking-calculator" aria-label="烹饪菜肴收益计算">
      <div class="calculator-table-scroll" tabindex="0" role="region" aria-label="菜谱性价比表">
        <table class="calculator-table">
          <thead><tr><th v-for="heading in ['菜品', '熟练度等级', '菜品价格', '卖出利润', '食用性价比', '菜谱信息', '食材列表']"
            :key="heading" scope="col">{{ heading }}</th></tr></thead>
          <tbody>
            <tr v-for="row in results.slice((page - 1) * size, page * size)" :key="row.id">
              <th scope="row"><WikiLink :href="'/cooking/#recipe-' + row.id" class="dish-link">
                <img v-if="row.icon" :src="asset(row.icon)" alt="" loading="lazy" /><span>{{ row.name }}</span>
              </WikiLink></th>
              <td><CookingStars :id="row.id" :outside-codex="!row.inHomepageCodex" /></td>
              <td class="dish-metric"><output class="dish-value market-price-frag" :aria-label="row.name + '预计售价（碎钱）'">
                <img v-if="row.estimate" class="market-price-icon" :src="coin" alt="" />
                <span>{{ row.estimate ? formatCookingPrice(row.estimate.price) : '—' }}</span>
              </output></td>
              <td class="dish-metric"><output class="dish-value">{{ row.estimate ? formatCookingProfit(row.estimate.profit) : '—' }}</output></td>
              <td class="dish-metric"><output class="dish-value">{{ row.estimate?.coinsPerStamina?.toFixed(2) ?? '—' }}</output></td>
              <td class="recipe-requirements">
                <div>厨具：{{ row.appliance || '未知' }}</div>
                <div class="recipe-info-lines"><span>效果：</span><div>
                  <div v-if="row.baseStamina">{{ row.baseStamina.points }} 力气</div>
                  <div v-for="effect in row.effects" :key="effect.name">{{ effect.name }}</div>
                  <span v-if="!row.baseStamina && !row.effects.length">待确认</span>
                </div></div>
                <div class="recipe-info-lines"><span>配方：</span><div>
                  <div v-for="slot in row.slots" :key="slot.slot">{{ slot.rule }}</div>
                  <span v-if="!row.slots.length">暂无固定配方</span>
                </div></div>
              </td>
              <td>
                <div v-if="row.slots.length" class="ingredient-list">
                  <label v-for="slot in row.slots" :key="slot.slot" class="cooking-ingredient">
                    <span class="cooking-ingredient-icon"><img v-if="slot.options[selected[row.id + ':' + slot.slot] ?? 0]?.icon"
                      :src="asset(slot.options[selected[row.id + ':' + slot.slot] ?? 0].icon!)" alt="" loading="lazy" /></span>
                    <select class="market-input" :aria-label="row.name + '食材' + slot.slot + '，' + slot.rule"
                      :disabled="slot.fixed || slot.options.length <= 1" :value="selected[row.id + ':' + slot.slot] ?? 0"
                      @change="selected[row.id + ':' + slot.slot] = Number(($event.target as HTMLSelectElement).value)">
                      <option v-if="!slot.options.length" :value="0">候选食材待确认</option>
                      <option v-for="(option, index) in slot.options" :key="option.itemId" :value="index">{{ option.name }}</option>
                    </select>
                    <span v-if="slot.options.length" class="cooking-ingredient-price market-price-frag">
                      <template v-if="slot.options[selected[row.id + ':' + slot.slot] ?? 0].price !== undefined">
                        <img class="market-price-icon" :src="coin" alt="" />{{ slot.options[selected[row.id + ':' + slot.slot] ?? 0].price }}
                      </template>
                      <template v-else>基价待确认</template>
                    </span>
                  </label>
                </div>
                <span v-else>—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <WikiPager :page="page" :pages="pages" :total="results.length" @change="page = $event" />
    <!-- #endif -->
    <!-- #ifndef H5 -->
    <view class="wiki-stack">
      <h1 class="sr-only">烹饪菜肴</h1>
      <view class="toolbar filter-panel">
        <view class="filter-search-row">
          <SearchField v-model="draft" class="filter-search-box" label="搜索菜名或编号" @submit="keyword = $event" />
          <text class="count-badge">{{ status || '共 ' + results.length + ' 道菜谱' }}</text>
        </view>
        <view class="wiki-row">
          <FilterPicker v-model="category" label="菜式" :options="categories" />
          <FilterPicker v-model="appliance" label="厨具" :options="appliances" />
          <FilterPicker label="标记" :options="Object.values(collectionOptions)"
            :model-value="collectionOptions[filters.collect as keyof typeof collectionOptions] ?? ''"
            @update:model-value="filters = { collect: $event === '已标记' ? 'done' : $event === '未标记' ? 'missing' : '' }" />
          <FilterPicker v-model="order" label="排序" :options="['卖出收益', '每点体力价值']" />
        </view>
      </view>
      <view class="grid compact-grid">
        <CatalogCard v-for="row in results.slice((page - 1) * size, page * size)" :key="row.id" :name="row.name"
          :icon="row.icon" :href="'/cooking/#recipe-' + row.id" :sub="row.appliance">
          <view class="value-controls">
            <CookingStars :id="row.id" :outside-codex="!row.inHomepageCodex" />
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
      <WikiPager :page="page" :pages="pages" @change="page = $event" />
    </view>
    <!-- #endif -->
  </WikiShell>
</template>

<style scoped>
.value-controls { display: grid; gap: 6px; min-width: 0; }
.value-controls .wiki-spec { display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; }
.ingredient-price-choice { max-width: 100%; white-space: normal; padding-block: 2px; }
/* #ifdef H5 */
.calculator-table-scroll { overflow-x: auto; border: 1px solid var(--line-soft); border-radius: 12px; }
.calculator-table { width: 100%; min-width: 900px; border-collapse: separate; border-spacing: 0; font-size: .83rem; }
.calculator-table th, .calculator-table td { padding: 8px 10px; text-align: left; vertical-align: middle; border-bottom: 1px solid var(--line-soft); }
.calculator-table thead th { background: var(--paper-warm); white-space: nowrap; }
.calculator-table tbody tr { background: var(--paper-card); }
.calculator-table tbody tr:nth-child(even) { background: var(--paper-soft); }
.calculator-table th:first-child { position: sticky; left: 0; z-index: 1; white-space: nowrap; }
.calculator-table tbody th { background: inherit; }
.calculator-table tbody tr:last-child > * { border-bottom: 0; }
.dish-metric { min-width: 112px; }
.dish-link { display: flex; align-items: center; gap: 9px; color: inherit; font-size: 1rem; line-height: 1.3; text-decoration: none; }
.dish-link:hover, .dish-link:focus-visible { text-decoration: underline; }
.dish-link img { width: 48px; height: 48px; object-fit: contain; flex: none; }
.dish-value { font-size: 1.16rem; font-weight: 800; font-variant-numeric: tabular-nums; }
.recipe-requirements { min-width: 150px; }
.recipe-info-lines { display: grid; grid-template-columns: max-content minmax(0, 1fr); }
@media (min-width: 1100px) { .recipe-info-lines { max-width: 140px; } }
.ingredient-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; min-width: 300px; }
.cooking-ingredient { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; border-radius: var(--radius-pill); background: var(--paper-soft); box-shadow: inset 0 0 0 1.5px var(--line-soft); }
.cooking-ingredient:focus-within { background: var(--paper-card); box-shadow: inset 0 0 0 2px var(--yellow-hover); }
.cooking-ingredient .market-input { width: 100%; height: 34px; padding: 0 4px 0 6px; border: 0; background: transparent; box-shadow: none; color: inherit; text-overflow: ellipsis; font-size: inherit; }
.cooking-ingredient .market-input:disabled { appearance: none; opacity: 1; }
.cooking-ingredient-price { padding-inline-end: 10px; font-size: .75rem; white-space: nowrap; font-variant-numeric: tabular-nums; color: var(--ink-2); }
.cooking-ingredient-icon:not(:empty) { padding-inline-start: 8px; }
.cooking-ingredient-icon img { display: block; width: 20px; height: 20px; object-fit: contain; }
@media (max-width: 560px) {
  .calculator-table tbody th { white-space: normal; max-width: 100px; }
  .calculator-table .dish-link { flex-direction: column; align-items: flex-start; gap: 3px; min-width: 82px; }
  .dish-link img { width: 36px; height: 36px; }
}
/* #endif */
</style>
