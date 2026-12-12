<script setup lang="ts">
import { useCatalogFeed } from "../../shared/catalog-batch";
import WikiImage from "../../components/WikiImage.vue";
import { computed, reactive, shallowRef, ref, watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { estimateCookingValue, formatCookingPrice, formatCookingProfit } from "../../../../../src/lib/cooking-value";
import { effectiveCookingStar } from "../../../../../src/lib/journal-backup";
import { itemQuality } from "../../../../../src/lib/catalog-quality";
import CatalogFilters from "../../components/CatalogFilters.vue";
import IndexPicker from "../../components/IndexPicker.vue";
import CookingStars from "../../components/CookingStars.vue";
import WikiPager from "../../components/WikiPager.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";
import type { CookingData, CookingPrices } from "../../shared/cooking";
import { calculatorRows, fullCalculatorRows, type CalculatorRow, type CookingCalculator, type Slot } from "../../shared/cooking-calculator";
import { loadCookingCalculator, loadVersionedData } from "../../shared/data";
import { isCollected, state } from "../../shared/journal";
import { pageOptions } from "../../shared/routes";
import { facetMatches } from "../../shared/filters";
import { matchesTerms, searchTerms } from "../../shared/search";

const rows = shallowRef<CalculatorRow[]>([]);
const bonuses = shallowRef<number[]>([]);
const selected = reactive<Record<string, number>>({});
const page = ref(1);
const size = 48;
const headings = ['菜品', '熟练度等级', '菜品价格', '卖出利润', '食用性价比', '菜谱信息', '食材列表'];
const keyword = ref("");
const filters = ref<Record<string, string>>({});
const status = ref("正在读取菜谱…");
const facets = (row: CalculatorRow) => ({
  quality: itemQuality(row.productQualityRank)?.label, appliance: row.appliance, dishTags: row.category,
  stamina: row.baseStamina && String(row.baseStamina.points),
  effects: [...new Set(row.effects.map(({ name }) => name.trim().split(/\s+/)[0]).filter(Boolean))].join("、") || "无效果",
  clientTierCn: row.clientTierCn,
});
const cards = computed<Record<string, string | undefined>[]>(() => rows.value.map(facets));
// Keep estimates lazy until a visible row or an explicit sort needs them.
const dishes = computed(() => rows.value.map(row => {
  const estimate = computed(() => {
    const star = effectiveCookingStar(isCollected("cooking", row.id), state.cookingStars[row.id]) || 1;
    return estimateCookingValue(row.baseStamina?.points, row.slots.map(slot =>
      slot.options[selected[row.id + ':' + slot.slot] ?? 0]), bonuses.value[star - 1]);
  });
  return { ...row, get estimate() { return estimate.value; } };
}));
const searchFields = computed(() => rows.value.map(row => [row.name, row.en, row.id, row.productId, row.appliance,
  ...row.nameVariants.map(({ name }) => name), ...row.slots.flatMap(slot => slot.options.map(option => option.name))]));
const results = computed(() => {
  const terms = searchTerms(keyword.value);
  const { sort, collect, ...dimensions } = filters.value;
  const active = Object.entries(dimensions).filter(([, value]) => value);
  const [field, direction] = (sort ?? "").split(":");
  const metric = ({ estimate }: { estimate: ReturnType<typeof estimateCookingValue> }) =>
    field === "value" ? estimate?.coinsPerStamina : field === "price" ? estimate?.price : estimate?.profit;
  const filtered = dishes.value.filter((row, index) => {
    return (!terms.length || matchesTerms(terms, ...searchFields.value[index]))
      && (!collect || facetMatches(collect, isCollected("cooking", row.id) ? "done" : "missing"))
      && active.every(([key, value]) => facetMatches(value, cards.value[index][key]));
  });
  if (!field) return filtered;
  return filtered.sort((a, b) => {
    const left = metric(a);
    const right = metric(b);
    if (left === undefined || right === undefined) return Number(left === undefined) - Number(right === undefined);
    return (left - right) * (direction === "asc" ? 1 : -1);
  });
});
watch([keyword, filters], () => { page.value = 1; });
// #ifdef H5
watch(keyword, value => {
  if (value) return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has("q")) return;
  url.searchParams.delete("q");
  window.history.replaceState(window.history.state, "", url);
});
// #endif
const pages = computed(() => Math.ceil(results.value.length / size));
watch(pages, count => { page.value = Math.min(page.value, Math.max(1, count)); });
const { rendered, mobile } = useCatalogFeed("cooking-value", results, page, size, [keyword, filters]);
const coin = asset("standalone/58952.png");

const labels = new WeakMap<Slot["options"], string[]>();
function ingredientLabels(slot: Slot) {
  const cached = labels.get(slot.options);
  if (cached) return cached;
  const values = slot.options.map(option => {
    // #ifndef H5
    return option.name + " · " + (option.cost ?? "未知");
    // #endif
    // #ifdef H5
    return option.name;
    // #endif
  });
  if (!values.length) values.push("候选食材待确认");
  labels.set(slot.options, values);
  return values;
}
async function loadDishes() {
  const calculator = await loadCookingCalculator<CookingCalculator>();
  if (calculator) return { rows: calculatorRows(calculator), bonuses: calculator.proficiencyBonuses };
  const [data, prices] = await Promise.all([loadVersionedData<CookingData>("cooking"), loadVersionedData<CookingPrices>("cookingValue")]);
  return { rows: fullCalculatorRows(data, prices), bonuses: prices.proficiencyBonuses };
}
onLoad(async options => {
  keyword.value = pageOptions(options).q ?? "";
  try {
    const data = await loadDishes();
    bonuses.value = data.bonuses;
    rows.value = data.rows;
    if (data.rows.some(({ id }) => isCollected("cooking", id))) filters.value = { collect: "done" };
    status.value = "";
  } catch {
    status.value = "菜价数据加载失败";
  }
});
</script>

<template>
  <WikiShell active="/guides/cooking-value/">
    <h1 class="sr-only">烹饪菜肴</h1>
    <CatalogFilters v-model:query="keyword" v-model:values="filters" kind="cooking-value" :cards="cards" :total="rows.length" :shown="results.length">
      <WikiPager v-if="!mobile" :page="page" :pages="pages" :total="results.length" top @change="page = $event" />
    </CatalogFilters>
    <p v-if="status" class="wiki-muted">{{ status }}</p>
    <section v-else class="cooking-calculator" aria-label="烹饪菜肴收益计算">
      <div class="calculator-table-scroll" tabindex="0" role="region" aria-label="菜谱性价比表">
        <view class="guide-table calculator-table" role="table">
          <view class="guide-row guide-header" role="row"><view class="guide-cell" role="columnheader" v-for="heading in headings" :key="heading">{{ heading }}</view></view>
          <view class="guide-body" role="rowgroup">
            <view role="row" class="guide-row" v-for="row in rendered" :key="row.id">
              <view class="dish-header">
                <view role="rowheader" class="guide-cell guide-title"><WikiLink :href="'/cooking/#recipe-' + row.id" class="dish-link">
                  <WikiImage class="dish-image" loading="lazy" v-if="row.icon" :src="asset(row.icon)" alt="" /><span class="dish-name">{{ row.name }}</span>
                </WikiLink></view>
                <view role="cell" class="guide-cell dish-stars"><CookingStars :id="row.id" :outside-codex="!row.inHomepageCodex" /></view>
              </view>
              <view role="cell" class="guide-cell dish-metric"><text class="metric-label">售价</text><view class="dish-value market-price-frag" :aria-label="row.name + '预计售价（碎钱）'">
                <WikiImage v-if="row.estimate" class="market-price-icon" :src="coin" alt="" />
                <span>{{ row.estimate ? formatCookingPrice(row.estimate.price) : '—' }}</span>
              </view></view>
              <view role="cell" class="guide-cell dish-metric"><text class="metric-label">利润</text><view class="dish-value">{{ row.estimate ? formatCookingProfit(row.estimate.profit) : '—' }}</view></view>
              <view role="cell" class="guide-cell dish-metric"><text class="metric-label">每点体力</text><view class="dish-value">{{ row.estimate?.coinsPerStamina?.toFixed(2) ?? '—' }}</view></view>
              <view role="cell" class="guide-cell recipe-requirements">
                <div>厨具：{{ row.appliance || '未知' }}</div>
                <div class="recipe-info-lines"><span>效果：</span><div class="recipe-items">
                  <div v-if="row.baseStamina">{{ row.baseStamina.points }} 力气</div>
                  <div v-for="effect in row.effects" :key="effect.name">{{ effect.name }}</div>
                  <span v-if="!row.baseStamina && !row.effects.length">待确认</span>
                </div></div>
                <div class="recipe-info-lines"><span>配方：</span><div class="recipe-items">
                  <div v-for="slot in row.slots" :key="slot.slot">{{ slot.rule }}</div>
                  <span v-if="!row.slots.length">暂无固定配方</span>
                </div></div>
              </view>
              <view role="cell" class="guide-cell dish-ingredients">
                <div v-if="row.slots.length" class="ingredient-list">
                  <div v-for="slot in row.slots" :key="slot.slot" class="cooking-ingredient">
                    <span class="cooking-ingredient-icon"><WikiImage class="ingredient-image" loading="lazy" v-if="slot.options[selected[row.id + ':' + slot.slot] ?? 0]?.icon"
                      :src="asset(slot.options[selected[row.id + ':' + slot.slot] ?? 0].icon ?? '')" alt="" /></span>
                    <IndexPicker :label="row.name + '食材' + slot.slot + '，' + slot.rule" :options="ingredientLabels(slot)"
                      :display-text="slot.options[selected[row.id + ':' + slot.slot] ?? 0]?.name ?? '候选食材待确认'"
                      :disabled="slot.fixed || slot.options.length <= 1" :model-value="selected[row.id + ':' + slot.slot] ?? 0"
                      @update:model-value="selected[row.id + ':' + slot.slot] = $event" />
                    <span v-if="slot.options.length" class="cooking-ingredient-price market-price-frag">
                      <template v-if="slot.options[selected[row.id + ':' + slot.slot] ?? 0].price !== undefined">
                        <WikiImage class="market-price-icon" :src="coin" alt="" />{{ slot.options[selected[row.id + ':' + slot.slot] ?? 0].price }}
                      </template>
                      <template v-else>基价待确认</template>
                    </span>
                  </div>
                </div>
                <span v-else>—</span>
                <text v-if="!row.estimate" class="metric-label">价格资料不足</text>
              </view>
            </view>
          </view>
        </view>
      </div>
    </section>
    <WikiPager v-if="!mobile" :page="page" :pages="pages" :total="results.length" @change="page = $event" />
  </WikiShell>
</template>

<style scoped>
.calculator-table-scroll { overflow-x: auto; border: 1px solid var(--line-soft); border-radius: 12px; }
.calculator-table { min-width: 900px; }
.calculator-table .guide-cell { vertical-align: middle; }
/* #ifdef H5 */
.cooking-calculator .calculator-table { display: table; }
.cooking-calculator .calculator-table .guide-body { display: table-row-group; }
.cooking-calculator .calculator-table .guide-row { display: table-row; }
.cooking-calculator .calculator-table .guide-cell { display: table-cell; padding: 8px 10px; }
.dish-header { display: contents; }
.calculator-table .guide-cell:first-child { position: sticky; left: 0; z-index: 1; white-space: nowrap; }
/* #endif */
.metric-label { display: none; }
.dish-metric { min-width: 112px; }
.dish-link { display: flex; align-items: center; gap: 9px; color: inherit; font-size: 1rem; line-height: 1.3; text-decoration: none; }
.dish-link:hover, .dish-link:focus-visible { text-decoration: underline; }
.dish-link .dish-image { width: 48px; height: 48px; object-fit: contain; flex: none; }
.dish-value { font-size: 1.16rem; font-weight: 800; font-variant-numeric: tabular-nums; }
.recipe-requirements { min-width: 150px; }
.recipe-info-lines { display: grid; grid-template-columns: max-content minmax(0, 1fr); }
@media (min-width: 1100px) { .recipe-info-lines { max-width: 140px; } }
.ingredient-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; min-width: 300px; }
.cooking-ingredient { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; border-radius: var(--radius-pill); background: var(--paper-soft); box-shadow: inset 0 0 0 1.5px var(--line-soft); }
.cooking-ingredient:focus-within { background: var(--paper-card); box-shadow: inset 0 0 0 2px var(--yellow-hover); }
.cooking-ingredient :deep(.market-input) { width: 100%; height: 34px; padding: 0 4px 0 6px; border: 0; background: transparent; box-shadow: none; color: inherit; text-overflow: ellipsis; font-size: inherit; }
.cooking-ingredient :deep(.market-input:disabled) { appearance: none; opacity: 1; }
.cooking-ingredient-price { padding-inline-end: 10px; font-size: .75rem; white-space: nowrap; font-variant-numeric: tabular-nums; color: var(--ink-2); }
.cooking-ingredient-icon:not(:empty) { padding-inline-start: 8px; }
.cooking-ingredient-icon .ingredient-image { display: block; width: 20px; height: 20px; object-fit: contain; }
/* #ifdef H5 */
@media (max-width: 560px) {
  .calculator-table .guide-body .guide-title { white-space: normal; max-width: 100px; }
  .calculator-table .dish-link { flex-direction: column; align-items: flex-start; gap: 3px; min-width: 82px; }
  .dish-link .dish-image { width: 36px; height: 36px; }
}
/* #endif */
/* #ifndef H5 */
.calculator-table-scroll { border: none; }
.calculator-table, .ingredient-list { min-width: 0; }
.calculator-table .guide-body .guide-row { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.dish-header, .recipe-requirements, .dish-ingredients { grid-column: 1 / -1; min-width: 0; }
.dish-header { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.dish-stars { flex: none; }
.dish-link { gap: 5px; font-size: 15px; }
.dish-link .dish-image { width: 36px; height: 36px; }
.dish-name { min-width: 0; overflow-wrap: anywhere; }
.calculator-table .dish-metric { min-width: 0; text-align: center; }
.metric-label { display: block; color: var(--ink-muted); font-size: 12px; }
.dish-metric .dish-value { font-size: 15px; overflow-wrap: anywhere; white-space: normal; }
.recipe-info-lines { max-width: none; }
.recipe-items { display: flex; flex-wrap: wrap; column-gap: 8px; overflow-wrap: anywhere; }
.ingredient-list { grid-template-columns: minmax(0, 1fr); }
.cooking-ingredient {
  grid-template-columns: 24px minmax(0, 1fr) auto; gap: 8px;
  min-width: 0; min-height: 40px; padding: 0 10px; box-sizing: border-box; font-size: 14px;
}
.cooking-ingredient-icon .ingredient-image { width: 24px; height: 24px; }
.cooking-ingredient-price { padding: 0; font-size: 13px; }
/* #endif */
</style>
