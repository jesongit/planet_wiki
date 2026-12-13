<script setup lang="ts">
import { useCatalogFeed } from "../../shared/catalog-batch";
import WikiButton from "../../components/WikiButton.vue";
import WikiImage from "../../components/WikiImage.vue";
import { computed, getCurrentInstance, shallowRef, ref, watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { itemQuality } from "../../../../../src/lib/catalog-quality";
import { effectiveCookingStar } from "../../../../../src/lib/journal-backup";
import { formatOptionLabel } from "../../../../../src/lib/filter-config";
import { tagTone } from "../../../../../src/lib/tag-tones";
import CatalogFilters from "../../components/CatalogFilters.vue";
import CatalogCard from "../../components/CatalogCard.vue";
import CookingStars from "../../components/CookingStars.vue";
import RecipeDetails from "../../components/RecipeDetails.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiPager from "../../components/WikiPager.vue";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";
import { type CookingData, type Recipe } from "../../shared/cooking";
import { catalogError, loadVersionedData } from "../../shared/data";
import { isCollected, state } from "../../shared/journal";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";
import { facetMatches } from "../../shared/filters";
import { matchesTerms, searchTerms } from "../../shared/search";

const data = shallowRef<CookingData>();
const failed = ref("");
const keyword = ref("");
const filters = ref<Record<string, string>>({});
let anchor = "";
const owner = getCurrentInstance()?.proxy;
const open = ref(0);
const foodsOpen = ref(false);
const page = ref(1);
const pageSize = 48;
watch([keyword, filters], () => { page.value = 1; }, { flush: "sync" });

const recipes = computed(() => data.value?.recipes ?? []);
const qualityLabel = (recipe: Recipe) => itemQuality(recipe.productQualityRank)?.label;
const collected = (id: number) => isCollected("cooking", id);
const proficiency = (id: number) => effectiveCookingStar(collected(id), state.cookingStars[id]);
const effects = (recipe: Recipe) => [...new Set(recipe.effects.map(({ name }) => name.trim()).filter(Boolean))];
const facets = (recipe: Recipe) => ({
  quality: qualityLabel(recipe), appliance: recipe.appliance, dishTags: recipe.category,
  stamina: recipe.baseStamina && String(recipe.baseStamina.points),
  effects: [...new Set(effects(recipe).map(name => name.split(/\s+/)[0]))].join("、") || "无效果", clientTierCn: recipe.clientTierCn,
});
const cards = computed<Record<string, string | undefined>[]>(() => recipes.value.map(facets));
const star = asset("official/star-brown.png");

const scoped = computed(() => recipes.value.filter(recipe => recipe.inHomepageCodex));
const progress = computed(() => ({
  done: scoped.value.filter(recipe => collected(recipe.id)).length, total: scoped.value.length,
}));
const visible = computed(() => {
  const terms = searchTerms(keyword.value);
  const { sort, collect, ...dimensions } = filters.value;
  const active = Object.entries(dimensions).filter(([, value]) => value);
  const [field, dir] = (sort ?? "").split(":");
  const direction = dir === "desc" ? -1 : 1;
  return recipes.value.filter((recipe, index) => {
    return (!terms.length || matchesTerms(terms, recipe.name, recipe.en, recipe.id, recipe.productId, recipe.appliance,
      ...recipe.nameVariants.map(v => v.name), ...recipe.ingredients.flatMap(slot => slot.options.map(item => item.name)))) &&
    active.every(([key, value]) => facetMatches(value, cards.value[index][key])) &&
    (!collect || facetMatches(collect, collected(recipe.id) ? "done" : "missing"));
  }).sort((a, b) => {
    if (field === "name") return direction * a.name.localeCompare(b.name, "zh-CN");
    if (field === "quality") return direction * ((a.productQualityRank ?? -1) - (b.productQualityRank ?? -1));
    if (field === "stamina") return direction * ((a.baseStamina?.points ?? -1) - (b.baseStamina?.points ?? -1));
    if (field === "proficiency") return direction * (proficiency(a.id) - proficiency(b.id));
    if (field === "missing") return direction * (Number(collected(a.id)) - Number(collected(b.id)));
    if (field === "recipeId") return direction * (a.id - b.id);
    return 0;
  });
});
const pages = computed(() => Math.ceil(visible.value.length / pageSize));
watch(pages, count => { page.value = Math.min(page.value, Math.max(1, count)); });
const { rendered, afterRender, mobile, locate } = useCatalogFeed("cooking", visible, page, pageSize, [keyword, filters]);
const foods = computed(() => [...data.value?.otherFoods ?? []].sort((a, b) => b.points - a.points));

const dishStyles = (recipe: Recipe) => recipe.dishTags?.join("、") || recipe.category;

async function load() {
  failed.value = "";
  await loadVersionedData<CookingData>("cooking").then(value => { data.value = value; }, reason => { failed.value = catalogError(reason, "菜谱加载失败"); });
  const index = visible.value.findIndex(recipe => "recipe-" + recipe.id === anchor);
  if (index !== -1) {
    open.value = visible.value[index].id;
    locate(index);
  }
  if (anchor.startsWith("food-")) foodsOpen.value = true;
  afterRender(() => scrollToAnchor(anchor, owner));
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
      <h1 class="sr-only">烹饪菜谱</h1>
      <CatalogFilters id="cooking-filters" v-model:query="keyword" v-model:values="filters" kind="cooking" :cards="cards" :total="recipes.length" :shown="visible.length">
        <template #tools><WikiLink href="/guides/cooking-value/" class="filter-quick-link guide-quick-link">烹饪菜肴</WikiLink></template>
        <template #extra>
          <text v-if="data" class="wiki-muted">拾光收藏 {{ progress.done }} / {{ progress.total }}</text>
        </template>
        <WikiPager v-if="!mobile" :page="page" :pages="pages" :total="visible.length" top @change="go" />
      </CatalogFilters>
      <view v-if="foods.length" id="other-food-stamina" class="staples-drawer other-food-drawer">
        <WikiButton type="button" class="staples-head" :class="{ 'is-open': foodsOpen }" :aria-expanded="foodsOpen" @click="foodsOpen = !foodsOpen">
          <WikiImage class="official-star-bullet" :src="star" alt="" mode="aspectFit" />
          <strong>其他食物恢复力气</strong><text class="staples-toggle-hint">{{ foodsOpen ? '收起 ▴' : '展开 ▾' }}</text>
        </WikiButton>
        <view v-if="foodsOpen" class="staples-grid">
          <view v-for="food in foods" :id="'food-' + food.id" :key="food.id" class="staple-mini-card">
            <view v-if="food.icon" class="thumb-box thumb-sm"><WikiImage loading="lazy" class="catalog-icon" :src="asset(food.icon)" alt="" mode="aspectFit" /></view>
            <view class="staple-info"><strong>{{ food.name }}</strong> <text class="tag tag-xs" :class="tagTone('stamina')">{{ food.points }} 力气</text></view>
          </view>
        </view>
      </view>
      <view v-if="failed" class="wiki-row"><text>{{ failed }}</text><WikiButton class="wiki-button" @click="load">重试</WikiButton></view>
      <text v-else-if="!data" class="wiki-muted">正在读取菜谱…</text>
      <template v-else>
        <view class="grid compact-grid cooking-grid">
          <CatalogCard v-for="recipe in rendered" :id="'recipe-' + recipe.id" :key="recipe.id" :name="recipe.name" :icon="recipe.icon"
            :tier="itemQuality(recipe.productQualityRank)?.tier">
            <template #head-right><CookingStars :id="recipe.id" :outside-codex="!recipe.inHomepageCodex" /></template>
            <template #sub>
              <span v-if="recipe.baseStamina" class="tag tag-xs" :class="tagTone('stamina')">{{ recipe.baseStamina.points }} 力气</span>
              <span v-for="effect in effects(recipe)" :key="effect" class="tag tag-xs" :class="tagTone('effects')">{{ effect }}</span>
              <span v-if="recipe.appliance" class="tag tag-xs" :class="tagTone('appliance')">{{ formatOptionLabel('appliance', recipe.appliance) }}</span>
              <span v-if="recipe.clientTierCn" class="tag tag-xs" :class="tagTone('tier')">{{ recipe.clientTierCn }}</span>
              <span v-if="dishStyles(recipe)" class="tag tag-xs" :class="tagTone('dishTags')">{{ dishStyles(recipe) }}</span>
              <span v-if="recipe.dishTagsMeatVeg?.length" class="tag tag-xs" :class="tagTone('dishTagsMeatVeg')">{{ recipe.dishTagsMeatVeg.join('、') }}</span>
              <span v-if="qualityLabel(recipe)" class="tag tag-xs" :class="tagTone('quality')">{{ qualityLabel(recipe) }}</span>
              <span v-if="recipe.taste" class="tag tag-xs" :class="tagTone('taste')">{{ recipe.taste }}</span>
            </template>
            <WikiButton type="button" class="compact-recipe-line recipe-summary" :aria-expanded="open === recipe.id" @click="open = open === recipe.id ? 0 : recipe.id">
              {{ recipe.summary || '自定义食材探索' }}
            </WikiButton>
            <p v-if="recipe.source" class="card-source-line recipe-source">{{ recipe.source }}</p>
            <view v-if="open === recipe.id" class="wiki-stack">
              <text v-if="recipe.desc">{{ recipe.desc }}</text>
              <text v-if="recipe.source" class="wiki-muted">{{ recipe.source }}</text>
              <view v-if="recipe.effects.length" class="wiki-row">
                <text v-for="effect in recipe.effects" :key="effect.name" class="tag tag-xs" :class="tagTone('effects')">{{ effect.name }}</text>
              </view>
              <RecipeDetails :recipe="recipe" />
            </view>
          </CatalogCard>
        </view>
        <WikiPager v-if="!mobile" :page="page" :pages="pages" :total="visible.length" @change="go" />
      </template>
  </WikiShell>
</template>

<style scoped>
@media (min-width: 900px) { .compact-grid.cooking-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.recipe-source { margin-top: auto; white-space: normal; overflow-wrap: anywhere; }
.recipe-summary { width: 100%; text-align: start; }
.recipe-summary:hover, .recipe-summary:focus-visible { text-decoration: underline; }
</style>
