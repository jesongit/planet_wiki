<script setup lang="ts">
import { computed, getCurrentInstance, ref, watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { itemQuality } from "../../../../../src/lib/catalog-quality";
import { effectiveCookingStar } from "../../../../../src/lib/journal-backup";
import { formatOptionLabel } from "../../../../../src/lib/filter-config";
import { tagTone } from "../../../../../src/lib/tag-tones";
// #ifdef H5
import CatalogFilters from "../../components/CatalogFilters.vue";
// #endif
import CatalogCard from "../../components/CatalogCard.vue";
import CookingStars from "../../components/CookingStars.vue";
import RecipeDetails from "../../components/RecipeDetails.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiPager from "../../components/WikiPager.vue";
import FilterPicker from "../../components/FilterPicker.vue";
import SearchField from "../../components/SearchField.vue";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";
import { type CookingData, type Recipe } from "../../shared/cooking";
import { loadVersionedData } from "../../shared/data";
import { isCollected, state } from "../../shared/journal";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";
import { facetMatches } from "../../shared/filters";
import { matchesTerms, searchTerms } from "../../shared/search";

const data = ref<CookingData>();
const failed = ref(false);
const keyword = ref("");
const draft = ref(keyword.value);
const category = ref("");
const appliance = ref("");
const quality = ref("");
const completion = ref("");
const order = ref("");
const filters = ref<Record<string, string>>({});
let anchor = "";
const owner = getCurrentInstance()?.proxy;
const open = ref(0);
const foodsOpen = ref(false);
const pantryOpen = ref(false);
const page = ref(1);
const pageSize = 48;
const difficulty = ref("");
const difficulties = computed(() => [...new Set(recipes.value.map(recipe => recipe.clientTierCn).filter(Boolean))]);
watch([keyword, category, appliance, quality, completion, order, difficulty, filters], () => { page.value = 1; }, { flush: "sync" });

const recipes = computed(() => data.value?.recipes ?? []);
const categories = computed(() => [...new Set(recipes.value.flatMap(recipe => recipe.category ? [recipe.category] : []))]);
const appliances = computed(() => [...new Set(recipes.value.map(recipe => recipe.appliance).filter(Boolean))]);
const qualityLabel = (recipe: Recipe) => itemQuality(recipe.productQualityRank)?.label;
const qualities = computed(() => [...new Set(recipes.value.flatMap(recipe => qualityLabel(recipe) ?? []))]);
const orders = ["名称", "品质", "恢复体力", "菜谱编号"];
const collected = (id: number) => isCollected("cooking", id);
const proficiency = (id: number) => effectiveCookingStar(collected(id), state.cookingStars[id]);
const effects = (recipe: Recipe) => [...new Set(recipe.effects.map(({ name }) => name.trim()).filter(Boolean))];
const facets = (recipe: Recipe) => ({
  quality: qualityLabel(recipe), appliance: recipe.appliance, dishTags: recipe.category,
  stamina: recipe.baseStamina && String(recipe.baseStamina.points),
  effects: [...new Set(effects(recipe).map(name => name.split(/\s+/)[0]))].join("、") || "无效果", clientTierCn: recipe.clientTierCn,
});
const cards = computed(() => recipes.value.map(facets));
const pantry = computed(() => {
  const items = new Map(recipes.value.flatMap(recipe => recipe.ingredients.flatMap(slot => slot.options))
    .filter(item => !item.candidate && item.source !== "来源待补录").map(item => [item.itemId, item]));
  return [...items.values()].sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
});
const star = asset("official/star-brown.png");

const progress = computed(() => {
  const rows = recipes.value.filter(recipe => recipe.inHomepageCodex);
  return { done: rows.filter(recipe => collected(recipe.id)).length, total: rows.length };
});
const visible = computed(() => {
  const terms = searchTerms(keyword.value);
  const { sort, collect, ...dimensions } = filters.value;
  const [field, dir] = (sort ?? "").split(":");
  const direction = dir === "desc" ? -1 : 1;
  return recipes.value.filter(recipe => {
    const data: Record<string, string | undefined> = facets(recipe);
    return matchesTerms(terms, recipe.name, recipe.en, recipe.id, recipe.productId, recipe.appliance,
      ...recipe.nameVariants.map(v => v.name), ...recipe.ingredients.flatMap(slot => slot.options.map(item => item.name))) &&
    Object.entries(dimensions).every(([key, value]) => facetMatches(value, data[key])) &&
    (!collect || facetMatches(collect, collected(recipe.id) ? "done" : "missing")) &&
    (!category.value || recipe.category === category.value) &&
    (!appliance.value || recipe.appliance === appliance.value) &&
    (!quality.value || qualityLabel(recipe) === quality.value) &&
    (!difficulty.value || recipe.clientTierCn === difficulty.value) &&
    (!completion.value || collected(recipe.id) === (completion.value === "已收藏"));
  }).sort((a, b) => {
    if (field === "name") return direction * a.name.localeCompare(b.name, "zh-CN");
    if (field === "quality") return direction * ((a.productQualityRank ?? -1) - (b.productQualityRank ?? -1));
    if (field === "stamina") return direction * ((a.baseStamina?.points ?? -1) - (b.baseStamina?.points ?? -1));
    if (field === "proficiency") return direction * (proficiency(a.id) - proficiency(b.id));
    if (field === "missing") return direction * (Number(collected(a.id)) - Number(collected(b.id)));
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
  draft.value = keyword.value = params.q ?? "";
  anchor = params.anchor ?? "";
  load();
});
</script>

<template>
  <WikiShell active="/cooking/" codex>
      <h1 class="sr-only">烹饪菜谱</h1>
      <!-- #ifdef H5 -->
      <CatalogFilters id="cooking-filters" v-model:query="keyword" v-model:values="filters" kind="cooking" :cards="cards" :total="recipes.length" :shown="visible.length">
        <template #tools><WikiLink href="/guides/cooking-value/" class="filter-quick-link cooking-price-link">菜价计算 →</WikiLink></template>
        <WikiPager :page="page" :pages="Math.ceil(visible.length / pageSize)" :total="visible.length" top @change="go" />
      </CatalogFilters>
      <details v-if="data" class="staples-drawer cooking-staples" @toggle="pantryOpen = ($event.target as HTMLDetailsElement).open">
        <summary class="staples-head"><img class="official-star-bullet" :src="star" alt="" /><strong>材料来源速查</strong><span class="staples-toggle-hint">展开/收起 ▾</span></summary>
        <div v-if="pantryOpen" class="staples-grid">
          <div v-for="item in pantry" :key="item.itemId" class="staple-mini-card">
            <span v-if="item.icon" class="thumb-box thumb-sm"><img :src="asset(item.icon)" alt="" loading="lazy" /></span>
            <div><strong>{{ item.name }}</strong><p>{{ item.source }}</p></div>
          </div>
        </div>
      </details>
      <details v-if="foods.length" id="other-food-stamina" class="staples-drawer other-food-drawer" :open="foodsOpen || undefined">
        <summary class="staples-head"><img class="official-star-bullet" :src="star" alt="" /><strong>其他食物恢复力气</strong><span class="staples-toggle-hint">展开/收起 ▾</span></summary>
        <div class="staples-grid">
          <div v-for="food in foods" :id="'food-' + food.id" :key="food.id" class="staple-mini-card">
            <span v-if="food.icon" class="thumb-box thumb-sm"><img :src="asset(food.icon)" alt="" loading="lazy" /></span>
            <div><strong>{{ food.name }}</strong> <span class="tag tag-xs" :class="tagTone('stamina')">{{ food.points }} 力气</span></div>
          </div>
        </div>
      </details>
      <!-- #endif -->
      <!-- #ifndef H5 -->
      <view id="cooking-filters" class="toolbar filter-panel">
        <text v-if="data" class="sr-only">拾光收藏 {{ progress.done }} / {{ progress.total }}</text>
        <view class="filter-search-row">
          <SearchField v-model="draft" class="filter-search-box" label="搜索菜谱"
            placeholder="搜索菜谱名称、英文名或 ID" @submit="keyword = $event" />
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
      <!-- #endif -->
      <view v-if="failed" class="wiki-row"><text>菜谱加载失败</text><button class="wiki-button" @click="load">重试</button></view>
      <text v-else-if="!data" class="wiki-muted">正在读取菜谱…</text>
      <template v-else>
        <view class="grid compact-grid cooking-grid">
          <CatalogCard v-for="recipe in visible.slice((page - 1) * pageSize, page * pageSize)" :id="'recipe-' + recipe.id" :key="recipe.id" :name="recipe.name" :icon="recipe.icon"
            :tier="itemQuality(recipe.productQualityRank)?.tier">
            <!-- #ifdef H5 -->
            <template #head-right><CookingStars :id="recipe.id" :outside-codex="!recipe.inHomepageCodex" /></template>
            <template #sub>
              <span v-if="recipe.baseStamina" class="tag tag-xs" :class="tagTone('stamina')">{{ recipe.baseStamina.points }} 力气</span>
              <span v-for="effect in effects(recipe)" :key="effect" class="tag tag-xs tag-green">{{ effect }}</span>
              <span v-if="recipe.appliance" class="tag tag-xs" :class="tagTone('appliance')">{{ formatOptionLabel('appliance', recipe.appliance) }}</span>
              <span v-if="recipe.clientTierCn" class="tag tag-xs" :class="tagTone('tier')">{{ recipe.clientTierCn }}</span>
              <span v-if="recipe.dishTags?.length || recipe.category" class="tag tag-xs tag-green">菜式：{{ recipe.dishTags?.join('、') || recipe.category }}</span>
              <span v-if="recipe.dishTagsMeatVeg?.length" class="tag tag-xs">荤素：{{ recipe.dishTagsMeatVeg.join('、') }}</span>
              <span v-if="qualityLabel(recipe)" class="tag tag-xs"><i class="tier-dot" :class="'is-' + itemQuality(recipe.productQualityRank)?.tier" />颜色：{{ qualityLabel(recipe) }}</span>
              <span v-if="recipe.taste" class="tag tag-xs">调味：{{ recipe.taste }}</span>
            </template>
            <button type="button" class="compact-recipe-line recipe-summary" :aria-expanded="open === recipe.id" @click="open = open === recipe.id ? 0 : recipe.id">
              {{ recipe.summary || '自定义食材探索' }}
            </button>
            <p v-if="recipe.source" class="card-source-line recipe-source">{{ recipe.source }}</p>
            <!-- #endif -->
            <!-- #ifndef H5 -->
            <template #sub><text v-for="tag in tags(recipe)" :key="tag" class="tag tag-xs">{{ tag }}</text></template>

            <text v-if="recipe.baseStamina" class="tag tag-gold">体力 +{{ recipe.baseStamina.points }}</text>
            <CookingStars :id="recipe.id" :outside-codex="!recipe.inHomepageCodex" />
            <button class="wiki-button" :aria-expanded="open === recipe.id" @click="open = open === recipe.id ? 0 : recipe.id">
              {{ open === recipe.id ? '收起菜谱' : '展开菜谱' }}
            </button>
            <!-- #endif -->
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
        <!-- #ifndef H5 -->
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
        <!-- #endif -->
      </template>
  </WikiShell>
</template>

<style scoped>
/* #ifdef H5 */
@media (min-width: 900px) { .compact-grid.cooking-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.recipe-source { margin-top: auto; white-space: normal; overflow-wrap: anywhere; }
.recipe-summary { width: 100%; text-align: start; }
.recipe-summary:hover, .recipe-summary:focus-visible { text-decoration: underline; }
.cooking-price-link { background: var(--yellow-soft); }
/* #endif */
</style>
