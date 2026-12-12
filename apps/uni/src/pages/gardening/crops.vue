<script setup lang="ts">
import { computed, getCurrentInstance, ref, watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { catalogPageSize } from "../../../../../src/lib/catalog-page";
import { cropQuality } from "../../../../../src/lib/catalog-quality";
import { compareFilterOptions } from "../../../../../src/lib/filter-config";
import { tagTone } from "../../../../../src/lib/tag-tones";
// #ifdef H5
import CatalogFilters from "../../components/CatalogFilters.vue";
// #endif
import CatalogCard from "../../components/CatalogCard.vue";
import CollectButton from "../../components/CollectButton.vue";
import FilterPicker from "../../components/FilterPicker.vue";
import SearchField from "../../components/SearchField.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiPager from "../../components/WikiPager.vue";
import WikiShell from "../../components/WikiShell.vue";
import { loadVersionedData } from "../../shared/data";
import { comparePlantSuites, type Crop, type GardeningData } from "../../shared/gardening";
import { isCollected } from "../../shared/journal";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";
import { facetMatches } from "../../shared/filters";
import { matchesTerms, searchTerms } from "../../shared/search";

const owner = getCurrentInstance()?.proxy;
const garden = ref<GardeningData>();
const failed = ref(false);
const keyword = ref("");
const draft = ref(keyword.value);
const cropName = ref("");
const form = ref("");
const quality = ref("");
const days = ref("");
const filters = ref<Record<string, string>>({});
const page = ref(1);
type Variant = Crop["variants"][number];
const variantMarked = (variant: Variant) => isCollected("crop-variants", variant.plantId) || isCollected("codex", variant.fruitId);
const mutations = (text?: string) => [...new Set([...(text ?? "").matchAll(/变异(绿|青|红|黄|蓝|紫)/g)].map(match => match[1]))];
const name = (crop: Crop) => crop.seedName.replace(/种子$/, "");
const cards = computed(() => garden.value?.crops.flatMap(crop => crop.variants.map(variant => ({
  crop: name(crop), mutation: mutations(variant.mutation).join("、"), quality: cropQuality(variant)?.label,
  days: String(crop.codexGrowth?.maturityDays ?? ""),
}))) ?? []);
const allVariants = computed(() => garden.value?.crops.flatMap(crop => crop.variants) ?? []);
const scoped = computed(() => allVariants.value.filter(variant => variant.inHomepageCodex));
const marked = computed(() => scoped.value.filter(({ plantId, fruitId }) =>
  isCollected("crop-variants", plantId) || isCollected("codex", fruitId)).length);
const formOptions = computed(() => [...new Set(allVariants.value.map(variant => variant.form))]);
const qualities = computed(() => [...new Set(allVariants.value.flatMap(variant => cropQuality(variant)?.label ?? []))]);
const maturityOptions = computed(() => [...new Set(garden.value?.crops.flatMap(crop =>
  crop.codexGrowth ? [`${crop.codexGrowth.maturityDays} 天`] : []))]);
const results = computed(() => {
  const terms = searchTerms(keyword.value);
  const [field, dir] = (filters.value.sort ?? "").split(":");
  const direction = dir === "desc" ? -1 : 1;
  const rows = garden.value?.crops.flatMap(crop => {
    if (cropName.value && crop.seedName !== cropName.value) return [];
    if (!facetMatches(filters.value.crop, name(crop))) return [];
    if (days.value && `${crop.codexGrowth?.maturityDays} 天` !== days.value) return [];
    const variants = crop.variants.filter(variant =>
      (!form.value || variant.form === form.value) &&
      (!quality.value || cropQuality(variant)?.label === quality.value) &&
      facetMatches(filters.value.quality, cropQuality(variant)?.label) &&
      facetMatches(filters.value.mutation, mutations(variant.mutation)) &&
      facetMatches(filters.value.collect, variantMarked(variant) ? "done" : "missing") &&
      matchesTerms(terms, crop.seedName, crop.en, crop.seedId, variant.fruitName, variant.plantName, variant.form,
        variant.plantId, variant.fruitId, variant.mutation, cropQuality(variant)?.label));
    return variants.map(variant => ({ crop, variant }));
  }).sort((a, b) => Number(b.variant.inHomepageCodex) - Number(a.variant.inHomepageCodex)
    || (a.variant.inHomepageCodex ? comparePlantSuites(a.variant.suiteId, b.variant.suiteId) : 0) || a.variant.fruitId - b.variant.fruitId) ?? [];
  if (field === "name") rows.sort((a, b) => direction * (a.variant.fruitName || a.variant.plantName).localeCompare(b.variant.fruitName || b.variant.plantName, "zh-CN"));
  if (field === "days") rows.sort((a, b) => direction * ((a.crop.codexGrowth?.maturityDays ?? 0) - (b.crop.codexGrowth?.maturityDays ?? 0)));
  if (field === "quality") rows.sort((a, b) => -direction * compareFilterOptions("crops", "quality", cropQuality(a.variant)?.label ?? "", cropQuality(b.variant)?.label ?? ""));
  if (field === "missing") rows.sort((a, b) => direction * (Number(variantMarked(a.variant)) - Number(variantMarked(b.variant))));
  return rows;
});
const pages = computed(() => Math.ceil(results.value.length / catalogPageSize));
const visible = computed(() => results.value.slice((page.value - 1) * catalogPageSize, page.value * catalogPageSize));
watch([keyword, cropName, form, quality, days, filters], () => { page.value = 1; }, { flush: "sync" });

onLoad(options => {
  const { q, anchor } = pageOptions(options);
  draft.value = keyword.value = q ?? "";
  loadVersionedData<GardeningData>("gardening").then(data => {
    garden.value = data;
    if (anchor?.startsWith("crop-")) draft.value = keyword.value = anchor.slice(5);
    else if (anchor) {
      const index = results.value.findIndex(({ variant }) => "fruit-" + variant.fruitId === anchor);
      if (index >= 0) page.value = Math.floor(index / catalogPageSize) + 1;
      scrollToAnchor(anchor, owner);
    }
  }, () => { failed.value = true; });
});
</script>

<template>
  <WikiShell active="/gardening/crops/" codex>
    <section id="crops" class="farming-section">
      <h1 class="sr-only">作物图鉴</h1>
      <text v-if="garden" class="sr-only">图鉴进度 {{ marked }} / {{ scoped.length }} · {{ garden.crops.length }} 种作物</text>
      <!-- #ifdef H5 -->
      <CatalogFilters v-model:query="keyword" v-model:values="filters" kind="crops" :cards="cards" :total="cards.length" :shown="results.length">
        <WikiPager :page="page" :pages="pages" :total="results.length" top @change="page = $event" />
      </CatalogFilters>
      <!-- #endif -->
      <!-- #ifndef H5 -->
      <view class="toolbar filter-panel">
        <view class="filter-search-row">
          <SearchField v-model="draft" class="filter-search-box" label="搜索作物"
            placeholder="搜索种子、果实名称或 ID" @submit="keyword = $event" />
          <WikiLink href="/gardening/cultivation/#crops" class="filter-quick-link">果王培育 →</WikiLink>
          <text v-if="garden" class="count-badge">{{ results.length }} 项</text>
        </view>
        <view class="wiki-row">
          <FilterPicker v-model="cropName" label="作物" :options="garden?.crops.map(crop => crop.seedName) ?? []" />
          <FilterPicker v-model="form" label="形态" :options="formOptions" />
          <FilterPicker v-model="quality" label="品质" :options="qualities" />
          <FilterPicker v-model="days" label="成熟天数" :options="maturityOptions" />
        </view>
        <WikiPager :page="page" :pages="pages" :total="results.length" top @change="page = $event" />
      </view>
      <!-- #endif -->
      <text v-if="!garden || !results.length" role="status">{{ failed ? "作物数据加载失败" : garden ? "没有符合条件的作物" : "正在读取作物图鉴…" }}</text>
      <view class="grid compact-grid">
        <CatalogCard v-for="{ crop, variant } in visible" :id="'fruit-' + variant.fruitId" :key="variant.plantId"
          :name="variant.fruitName || variant.plantName" :icon="variant.icon" :tier="cropQuality(variant)?.tier"
          :tier-label="cropQuality(variant)?.label ?? variant.rank" :sub="variant.mutation">
          <template v-if="crop.codexGrowth" #sub>
            <text class="tag tag-xs" :class="tagTone('maturity')" :title="variant.mutation">{{ crop.codexGrowth.maturityDays }}天成熟</text>
            <text class="tag tag-xs" :class="tagTone('harvest')" :title="crop.source">收获 {{ crop.codexGrowth.harvestRounds }}茬</text>
          </template>
          <template #head-right><view class="entry-actions is-inline"><CollectButton kind="crop-variants" :id="variant.plantId" :alias="{ kind: 'codex', id: variant.fruitId }" /></view></template>
        </CatalogCard>
      </view>
      <WikiPager :page="page" :pages="pages" :total="results.length" @change="page = $event" />
    </section>
  </WikiShell>
</template>
