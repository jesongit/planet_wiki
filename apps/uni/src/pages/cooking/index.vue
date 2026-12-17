<script setup lang="ts">
import { useCatalogFeed } from "../../shared/catalog-batch";
import WikiButton from "../../components/WikiButton.vue";
import WikiImage from "../../components/WikiImage.vue";
import { computed, getCurrentInstance, reactive, shallowRef, ref, watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { itemQuality } from "../../../../../src/lib/catalog-quality";
import { effectiveCookingStar } from "../../../../../src/lib/journal-backup";
import { formatOptionLabel } from "../../../../../src/lib/filter-config";
import { tagTone } from "../../../../../src/lib/tag-tones";
import CatalogFilters from "../../components/CatalogFilters.vue";
import CatalogCard from "../../components/CatalogCard.vue";
import CookingStars from "../../components/CookingStars.vue";
import CatalogRewards from "../../components/CatalogRewards.vue";
import ItemUsesButton from "../../components/ItemUsesButton.vue";
import ItemUsesDialog from "../../components/ItemUsesDialog.vue";
import RecipeSlots from "../../components/RecipeSlots.vue";
import { compareCookingValues, estimateCookingValue } from "../../../../../src/lib/cooking-value";
import { recipeIngredients } from "../../shared/cooking-calculator";
import WikiPager from "../../components/WikiPager.vue";
import WikiLink from "../../components/WikiLink.vue";
import { linkFeasts } from "./feasts";
import GuideTools from "../../components/GuideTools.vue";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";
import { type CookingData, type CookingPrices, type Recipe } from "../../shared/cooking";
import { catalogError, loadVersionedData } from "./data";
import { isCollected, state } from "../../shared/journal";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";
import { facetMatches } from "../../shared/filters";
import { matchesTerms, searchTerms } from "../../shared/search";

const data = shallowRef<CookingData>();
const prices = shallowRef<CookingPrices>();
const choices = reactive<Record<number, Record<number, number>>>({});
function choose(id: number, slot: number, index: number) {
  choices[id] ??= {};
  choices[id][slot] = index;
}
const failed = ref("");
const keyword = ref("");
const useId = ref(0);
const filters = ref<Record<string, string>>({});
let anchor = "";
const owner = getCurrentInstance()?.proxy;
const foodsOpen = ref(false);
const page = ref(1);
const pageSize = 48;
watch([keyword, filters], () => { page.value = 1; }, { flush: "sync" });

const recipes = computed(() => linkFeasts(data.value?.recipes ?? []));
const qualityLabel = (recipe: Recipe) => itemQuality(recipe.productQualityRank)?.label;
const collected = (id: number) => isCollected("cooking", id);
const proficiency = (id: number) => effectiveCookingStar(collected(id), state.cookingStars[id]);
// 每道菜按需计算，卡片和跨页排序共用同一份选材与估价。
const dishes = computed(() => new Map(recipes.value.map(recipe => {
  const groups = computed(() => recipeIngredients(recipe, prices.value, choices[recipe.id]));
  const estimate = computed(() => {
    const bonus = prices.value?.proficiencyBonuses[(proficiency(recipe.id) || 1) - 1];
    if (bonus === undefined) return;
    return estimateCookingValue(recipe.baseStamina?.points, groups.value.map(slot => slot.current), bonus);
  });
  return [recipe.id, { groups, estimate }] as const;
})));
const dish = (id: number) => dishes.value.get(id)!;
const effects = (recipe: Recipe) => [...new Set(recipe.effects.map(({ name }) => name.trim()).filter(Boolean))];
const facets = (recipe: Recipe) => ({
  quality: qualityLabel(recipe), appliance: recipe.appliance, dishTags: recipe.category,
  stamina: recipe.baseStamina && String(recipe.baseStamina.points),
  effects: [...new Set(effects(recipe).map(name => name.split(/\s+/)[0]))].join("、") || "无效果", clientTierCn: recipe.clientTierCn,
});
const cards = computed<Record<string, string | undefined>[]>(() => recipes.value.map(facets));
const star = asset("official/star-brown.png");

const visible = computed(() => {
  const terms = searchTerms(keyword.value);
  const { sort, collect, ...dimensions } = filters.value;
  const active = Object.entries(dimensions).filter(([, value]) => value);
  const [field, dir] = (sort ?? "").split(":");
  const direction = dir === "desc" ? -1 : 1;
  const metric = field === "value" ? "coinsPerStamina" : field === "price" || field === "profit" ? field : undefined;
  return recipes.value.filter((recipe, index) => {
    return (!terms.length || matchesTerms(terms, recipe.name, recipe.en, recipe.id, recipe.productId, recipe.appliance,
      ...recipe.nameVariants.map(v => v.name), ...recipe.ingredients.flatMap(slot => slot.options.map(item => item.name)))) &&
    active.every(([key, value]) => facetMatches(value, cards.value[index][key])) &&
    (!collect || facetMatches(collect, collected(recipe.id) ? "done" : "missing"));
  }).sort((a, b) => {
    if (metric) return compareCookingValues(dish(a.id).estimate.value?.[metric], dish(b.id).estimate.value?.[metric], direction);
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
  if (!data.value) return;
  // 旧表没有区分商店进价和收购价，缺少新版价格时仍可查配方。
  loadVersionedData<CookingPrices>("cookingValue").then(value => {
    if (value.ingredientBuyback) prices.value = value;
  }).catch(() => { prices.value = undefined; });
  const index = visible.value.findIndex(recipe => "recipe-" + recipe.id === anchor);
  if (index !== -1) locate(index);
  if (anchor.startsWith("food-")) foodsOpen.value = true;
  afterRender(() => scrollToAnchor(anchor, owner));
}

function go(next: number) {
  page.value = next;
  scrollToAnchor("cooking-filters", owner);
}

// 仅在展开或从旧分享进入时读取熟练度说明。
const toolOpen = ref<boolean>();

// 同页定位，避免小程序替换整个列表导致已选食材丢失。
function showRecipe(id: number) {
  if (!recipes.value.some(row => row.id === id)) return;
  if (!visible.value.some(row => row.id === id)) {
    keyword.value = "";
    if (!visible.value.some(row => row.id === id)) {
      filters.value = filters.value.sort ? { sort: filters.value.sort } : {};
    }
  }
  locate(visible.value.findIndex(row => row.id === id));
  afterRender(() => scrollToAnchor("recipe-" + id, owner));
}

onLoad(options => {
  const params = pageOptions(options);
  if (params.tool === "cooking") toolOpen.value = true;
  keyword.value = params.q ?? "";
  anchor = params.anchor ?? "";
  load();
});

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

const shareOptions = () => ({ path: "/pages/cooking/index", title: "烹饪图鉴", query: { tool: toolOpen.value ? "cooking" : undefined } });
onShareAppMessage(() => shareCard(shareOptions()));
onShareTimeline(() => shareTimeline(shareOptions()));
// #endif
</script>

<template>
  <WikiShell active="/cooking/" codex>
      <h1 class="sr-only">烹饪菜谱</h1>
      <CatalogFilters id="cooking-filters" v-model:query="keyword" v-model:values="filters" kind="cooking" :cards="cards" :total="recipes.length" :shown="visible.length">
        <template #tools>
          <WikiButton class="filter-quick-link" :aria-expanded="!!toolOpen" @click="toolOpen = !toolOpen">烹饪熟练度 {{ toolOpen ? '▴' : '▾' }}</WikiButton>
        </template>
        <WikiPager v-if="!mobile" :page="page" :pages="pages" :total="visible.length" top @change="go" />
      </CatalogFilters>
      <CatalogRewards kind="cooking" />
      <view v-if="toolOpen !== undefined" v-show="toolOpen">
        <GuideTools kind="cooking" embedded />
      </view>
      <view v-if="foods.length" id="other-food-stamina" class="staples-drawer other-food-drawer">
        <WikiButton type="button" class="staples-head" :class="{ 'is-open': foodsOpen }" :aria-expanded="foodsOpen" @click="foodsOpen = !foodsOpen">
          <WikiImage class="official-star-bullet" :src="star" alt="" mode="aspectFit" />
          <strong>其他食物恢复力气</strong><text class="staples-toggle-hint">{{ foodsOpen ? '收起 ▴' : '展开 ▾' }}</text>
        </WikiButton>
        <view v-if="foodsOpen" class="staples-grid">
          <view v-for="food in foods" :id="'food-' + food.id" :key="food.id" class="staple-mini-card">
            <view v-if="food.icon" class="thumb-box thumb-sm"><WikiImage loading="lazy" class="catalog-icon" :src="asset(food.icon)" alt="" mode="aspectFit" /></view>
            <view class="staple-info"><strong>{{ food.name }}</strong> <text class="tag tag-xs" :class="tagTone('stamina')">{{ food.points }} 力气</text></view>
            <ItemUsesButton :id="food.id" @open="useId = $event" />
          </view>
        </view>
      </view>
      <view v-if="failed" class="wiki-row"><text>{{ failed }}</text><WikiButton class="wiki-button" @click="load">重试</WikiButton></view>
      <text v-else-if="!data" class="wiki-muted">正在读取菜谱…</text>
      <template v-else>
        <view class="grid compact-grid cooking-grid">
          <CatalogCard v-for="recipe in rendered" :id="'recipe-' + recipe.id" :key="recipe.id" :name="recipe.name" :icon="recipe.icon"
            :tier="itemQuality(recipe.productQualityRank)?.tier" :tier-label="[recipe.clientTierCn, dishStyles(recipe) || '']">
            <template #head-right><CookingStars :id="recipe.id" :outside-codex="!recipe.inHomepageCodex" /></template>
            <template #sub>
              <span v-if="recipe.baseStamina" class="tag tag-xs" :class="tagTone('stamina')">{{ recipe.baseStamina.points }} 力气</span>
              <span v-for="effect in effects(recipe)" :key="effect" class="tag tag-xs" :class="tagTone('effects')">{{ effect }}</span>
              <span v-if="recipe.appliance" class="tag tag-xs" :class="tagTone('appliance')">{{ formatOptionLabel('appliance', recipe.appliance) }}</span>
              <span v-if="recipe.dishTagsMeatVeg?.length" class="tag tag-xs" :class="tagTone('dishTagsMeatVeg')">{{ recipe.dishTagsMeatVeg.join('、') }}</span>
              <span v-if="qualityLabel(recipe)" class="tag tag-xs" :class="tagTone('quality')">{{ qualityLabel(recipe) }}</span>
              <span v-if="recipe.taste" class="tag tag-xs" :class="tagTone('taste')">{{ recipe.taste }}</span>
            </template>
            <RecipeSlots :recipe="recipe" :star="proficiency(recipe.id) || 1"
              :groups="dish(recipe.id).groups.value" :estimate="dish(recipe.id).estimate.value"
              @choose="(slot, index) => choose(recipe.id, slot, index)" />
            <view v-if="recipe.upgrade" class="drink-upgrade">
              <text>{{ recipe.upgrade.label }}</text>
              <WikiLink v-for="target in recipe.upgrade.targets" :key="target.id" class="drink-link"
                :href="'/cooking/#recipe-' + target.id" inline @follow="showRecipe(target.id)">{{ target.name }} ›</WikiLink>
            </view>
            <WikiLink v-if="recipe.feast" class="recipe-feast" :href="'/cooking/#recipe-' + recipe.feast.id"
              inline @follow="showRecipe(recipe.feast.id)">
              <text>{{ recipe.dishTags[0] }}类</text><text class="feast-name">{{ recipe.feast.name }} ›</text>
            </WikiLink>
            <text v-if="recipe.source" class="recipe-source">{{ recipe.source }}</text>
          </CatalogCard>
        </view>
        <WikiPager v-if="!mobile" :page="page" :pages="pages" :total="visible.length" @change="go" />
      </template>
      <ItemUsesDialog v-if="useId" :id="useId" @close="useId = 0" />
  </WikiShell>
</template>

<style scoped>
.compact-grid.cooking-grid { grid-template-columns: repeat(auto-fill, minmax(min(100%, 312px), 1fr)); align-items: start; }
.cooking-grid :deep(.card-head) { position: relative; }
.cooking-grid :deep(.card-head-right) { position: absolute; top: 0; right: 0; }
.cooking-grid :deep(.card-title-line) { padding-right: 112px; min-height: 27px; }
.drink-upgrade { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font-size: 12px; color: var(--ink-2); }
.drink-link { display: inline-flex; align-items: center; min-height: 32px; padding: 0 10px; background: var(--paper-soft); border-radius: var(--radius-pill); color: var(--green-dark); font-weight: 700; text-decoration: none; }
.recipe-feast { display: inline-flex; align-self: flex-start; align-items: center; flex-wrap: wrap; gap: 2px 8px; box-sizing: border-box; max-width: 100%; min-height: 32px; padding: 4px 10px; border-radius: var(--radius-pill); font-size: 12px; color: var(--ink-2); background: var(--paper-soft); text-decoration: none; }
.recipe-feast .feast-name { color: var(--green-dark); font-weight: 700; }
.recipe-source { margin-top: auto; overflow-wrap: anywhere; color: var(--ink-2); font-size: 12px; }
</style>
