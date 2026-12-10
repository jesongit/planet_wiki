<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { itemQuality } from "../../../../../src/lib/catalog-quality";
import CatalogCard from "../../components/CatalogCard.vue";
import CollectButton from "../../components/CollectButton.vue";
import FilterPicker from "../../components/FilterPicker.vue";
import WikiShell from "../../components/WikiShell.vue";
import { type CookingData, type Recipe } from "../../shared/cooking";
import { loadVersionedData } from "../../shared/data";
import { isCollected } from "../../shared/journal";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";
import { matchesTerms, searchTerms } from "../../shared/search";

const data = ref<CookingData>();
const failed = ref(false);
const keyword = ref("");
const category = ref("");
const appliance = ref("");
const quality = ref("");
const completion = ref("");
const order = ref("");
let anchor = "";

const recipes = computed(() => data.value?.recipes ?? []);
const categories = computed(() => [...new Set(recipes.value.flatMap(recipe => recipe.category ? [recipe.category] : []))]);
const appliances = computed(() => [...new Set(recipes.value.map(recipe => recipe.appliance).filter(Boolean))]);
const qualityLabel = (recipe: Recipe) => itemQuality(recipe.productQualityRank)?.label;
const qualities = computed(() => [...new Set(recipes.value.flatMap(recipe => qualityLabel(recipe) ?? []))]);
const orders = ["名称", "品质", "恢复体力", "菜谱编号"];
const collected = (id: number) => isCollected("cooking", id);

const progress = computed(() => {
  const rows = recipes.value.filter(recipe => recipe.inHomepageCodex);
  return { done: rows.filter(recipe => collected(recipe.id)).length, total: rows.length };
});
const visible = computed(() => {
  const terms = searchTerms(keyword.value);
  return recipes.value.filter(recipe =>
    matchesTerms(terms, recipe.name, recipe.en, recipe.id, recipe.productId, ...recipe.nameVariants.map(v => v.name)) &&
    (!category.value || recipe.category === category.value) &&
    (!appliance.value || recipe.appliance === appliance.value) &&
    (!quality.value || qualityLabel(recipe) === quality.value) &&
    (!completion.value || collected(recipe.id) === (completion.value === "已收藏")),
  ).sort((a, b) => {
    switch (order.value) {
      case "名称": return a.name.localeCompare(b.name, "zh-CN") || a.id - b.id;
      case "品质": return (b.productQualityRank ?? -1) - (a.productQualityRank ?? -1) || a.id - b.id;
      case "恢复体力": return (b.baseStamina?.points ?? -1) - (a.baseStamina?.points ?? -1) || a.id - b.id;
      case "菜谱编号": return a.id - b.id;
      default: return Number(b.inHomepageCodex) - Number(a.inHomepageCodex) || a.id - b.id;
    }
  });
});
const foods = computed(() => [...data.value?.otherFoods ?? []].sort((a, b) => b.points - a.points));

function tags(recipe: Recipe) {
  return [recipe.category, recipe.appliance, qualityLabel(recipe)].filter((tag): tag is string => Boolean(tag));
}

async function load() {
  failed.value = false;
  await loadVersionedData<CookingData>("cooking").then(value => { data.value = value; }, () => { failed.value = true; });
  await scrollToAnchor(anchor);
}

onLoad(options => {
  const params = pageOptions(options);
  keyword.value = params.q ?? "";
  anchor = params.anchor ?? "";
  load();
});
</script>

<template>
  <WikiShell active="/cooking/" codex>
    <view class="wiki-stack">
      <view class="filter-bar wiki-stack">
        <text class="page-title wiki-title" role="heading" aria-level="1">烹饪图鉴</text>
        <text v-if="data" class="wiki-muted">拾光收藏 {{ progress.done }} / {{ progress.total }}</text>
        <input v-model="keyword" class="wiki-input input-box" placeholder="搜索菜谱名称、英文名或 ID" aria-label="搜索菜谱" />
        <view class="wiki-row">
          <FilterPicker v-model="category" label="分类" :options="categories" />
          <FilterPicker v-model="appliance" label="厨具" :options="appliances" />
          <FilterPicker v-model="quality" label="品质" :options="qualities" />
          <FilterPicker v-model="completion" label="收藏" :options="['已收藏', '未收藏']" />
          <FilterPicker v-model="order" label="排序" :options="orders" />
        </view>
      </view>
      <view v-if="failed" class="wiki-row"><text>菜谱加载失败</text><button class="wiki-button" @click="load">重试</button></view>
      <text v-else-if="!data" class="wiki-muted">正在读取菜谱…</text>
      <template v-else>
        <text class="wiki-muted">{{ visible.length ? `共 ${visible.length} 道菜谱` : "没有符合条件的菜谱" }}</text>
        <view class="grid compact-grid">
          <CatalogCard v-for="recipe in visible" :key="recipe.id" :name="recipe.name" :icon="recipe.icon"
            :href="'/cooking/' + recipe.id + '/'" :sub="recipe.summary" :tags="tags(recipe)" :tag-tones="['tag-green', 'tag-purple', 'tag-blue']"
            :tier="itemQuality(recipe.productQualityRank)?.tier" :tier-label="qualityLabel(recipe)">
            <template #actions><CollectButton kind="cooking" :id="recipe.id" /></template>
            <text v-if="recipe.baseStamina" class="tag tag-gold">体力 +{{ recipe.baseStamina.points }}</text>
          </CatalogCard>
        </view>
        <view v-if="foods.length" class="detail-sheet staples-drawer wiki-stack">
          <text class="wiki-heading" role="heading" aria-level="2">其他体力食物</text>
          <view class="grid compact-grid">
            <view v-for="food in foods" :id="'food-' + food.id" :key="food.id">
              <CatalogCard :name="food.name" :icon="food.icon" :sub="'体力 +' + food.points" />
            </view>
          </view>
        </view>
      </template>
    </view>
  </WikiShell>
</template>
