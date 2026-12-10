<script setup lang="ts">
import { computed, getCurrentInstance, ref, watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { itemQuality } from "../../../../../src/lib/catalog-quality";
import CatalogCard from "../../components/CatalogCard.vue";
import CookingStars from "../../components/CookingStars.vue";
import RecipeDetails from "../../components/RecipeDetails.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiPager from "../../components/WikiPager.vue";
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
const owner = getCurrentInstance()?.proxy;
const open = ref(0);
const foodsOpen = ref(false);
const page = ref(1);
const pageSize = 48;
const difficulty = ref("");
const difficulties = computed(() => [...new Set(recipes.value.map(recipe => recipe.clientTierCn).filter(Boolean))]);
watch([keyword, category, appliance, quality, completion, order, difficulty], () => { page.value = 1; }, { flush: "sync" });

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
    (!difficulty.value || recipe.clientTierCn === difficulty.value) &&
    (!completion.value || collected(recipe.id) === (completion.value === "已收藏")),
  ).sort((a, b) => {
    switch (order.value) {
      case "名称": return a.name.localeCompare(b.name, "zh-CN") || a.id - b.id;
      case "品质": return (b.productQualityRank ?? -1) - (a.productQualityRank ?? -1) || a.id - b.id;
      case "恢复体力": return (b.baseStamina?.points ?? -1) - (a.baseStamina?.points ?? -1) || a.id - b.id;
      case "菜谱编号": return a.id - b.id;
      default: return 0;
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
  const index = visible.value.findIndex(recipe => "recipe-" + recipe.id === anchor);
  if (index !== -1) {
    open.value = visible.value[index].id;
    page.value = Math.floor(index / pageSize) + 1;
  }
  if (anchor.startsWith("food-")) foodsOpen.value = true;
  await scrollToAnchor(anchor, owner);
}

function go(next: number) {
  page.value = next;
  scrollToAnchor("cooking-filters", owner);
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
      <h1 class="sr-only">烹饪菜谱</h1>
      <view id="cooking-filters" class="toolbar filter-panel">
        <text v-if="data" class="sr-only">拾光收藏 {{ progress.done }} / {{ progress.total }}</text>
        <view class="filter-search-row">
          <view class="filter-search-box">
            <input v-model="keyword" class="input-box" placeholder="搜索菜谱名称、英文名或 ID" aria-label="搜索菜谱" />
          </view>
          <WikiLink href="/guides/cooking-value/" class="filter-quick-link">菜价计算 →</WikiLink>
        </view>
        <view class="wiki-row">
          <FilterPicker v-model="category" label="分类" :options="categories" />
          <FilterPicker v-model="appliance" label="厨具" :options="appliances" />
          <FilterPicker v-model="quality" label="品质" :options="qualities" />
          <FilterPicker v-model="difficulty" label="制作难度" :options="difficulties" />
          <FilterPicker v-model="completion" label="收藏" :options="['已收藏', '未收藏']" />
          <FilterPicker v-model="order" label="排序" :options="orders" />
        </view>
        <WikiPager :page="page" :pages="Math.ceil(visible.length / pageSize)" :total="visible.length" top @change="go" />
      </view>
      <view v-if="failed" class="wiki-row"><text>菜谱加载失败</text><button class="wiki-button" @click="load">重试</button></view>
      <text v-else-if="!data" class="wiki-muted">正在读取菜谱…</text>
      <template v-else>
        <text class="wiki-muted">{{ visible.length ? `共 ${visible.length} 道菜谱` : "没有符合条件的菜谱" }}</text>
        <view class="grid compact-grid">
          <CatalogCard v-for="recipe in visible.slice((page - 1) * pageSize, page * pageSize)" :id="'recipe-' + recipe.id" :key="recipe.id" :name="recipe.name" :icon="recipe.icon"
            :sub="recipe.summary" :tags="tags(recipe)" :tag-tones="['tag-green', 'tag-purple', 'tag-blue']" tags-in-header
            :tier="itemQuality(recipe.productQualityRank)?.tier" :tier-label="qualityLabel(recipe)">

            <text v-if="recipe.baseStamina" class="tag tag-gold">体力 +{{ recipe.baseStamina.points }}</text>
            <CookingStars :id="recipe.id" />
            <button class="wiki-button" :aria-expanded="open === recipe.id" @click="open = open === recipe.id ? 0 : recipe.id">
              {{ open === recipe.id ? '收起菜谱' : '展开菜谱' }}
            </button>
            <view v-if="open === recipe.id" class="wiki-stack">
              <text v-if="recipe.desc">{{ recipe.desc }}</text>
              <text v-if="recipe.source" class="wiki-muted">{{ recipe.source }}</text>
              <view v-if="recipe.effects.length" class="wiki-row">
                <text v-for="effect in recipe.effects" :key="effect.name" class="wiki-tag">{{ effect.name }}</text>
              </view>
              <RecipeDetails :recipe="recipe" />
            </view>
          </CatalogCard>
        </view>
        <WikiPager :page="page" :pages="Math.ceil(visible.length / pageSize)" :total="visible.length" @change="go" />
        <view v-if="foods.length" class="staples-drawer">
          <button type="button" class="staples-head" :aria-expanded="foodsOpen" @click="foodsOpen = !foodsOpen">
            其他体力食物 <text class="portal-count-pill">{{ foods.length }} 项</text>
            <text class="staples-toggle-hint">{{ foodsOpen ? '收起' : '展开' }} ▾</text>
          </button>
          <view v-if="foodsOpen" class="grid compact-grid staples-grid">
            <view v-for="food in foods" :id="'food-' + food.id" :key="food.id">
              <CatalogCard :name="food.name" :icon="food.icon" :sub="'体力 +' + food.points" />
            </view>
          </view>
        </view>
      </template>
    </view>
  </WikiShell>
</template>
