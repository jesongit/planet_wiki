<script setup lang="ts">
import { computed, getCurrentInstance, ref, watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { catalogPageSize } from "../../../../../src/lib/catalog-page";
import { cropQuality } from "../../../../../src/lib/catalog-quality";
import CatalogCard from "../../components/CatalogCard.vue";
import CollectButton from "../../components/CollectButton.vue";
import FilterPicker from "../../components/FilterPicker.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiPager from "../../components/WikiPager.vue";
import WikiShell from "../../components/WikiShell.vue";
import { loadVersionedData } from "../../shared/data";
import type { GardeningData } from "../../shared/gardening";
import { isCollected } from "../../shared/journal";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";
import { matchesTerms, searchTerms } from "../../shared/search";

const owner = getCurrentInstance()?.proxy;
const garden = ref<GardeningData>();
const failed = ref(false);
const keyword = ref("");
const cropName = ref("");
const form = ref("");
const quality = ref("");
const days = ref("");
const page = ref(1);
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
  return garden.value?.crops.flatMap(crop => {
    if (cropName.value && crop.seedName !== cropName.value) return [];
    if (days.value && `${crop.codexGrowth?.maturityDays} 天` !== days.value) return [];
    const variants = crop.variants.filter(variant =>
      (!form.value || variant.form === form.value) &&
      (!quality.value || cropQuality(variant)?.label === quality.value) &&
      matchesTerms(terms, crop.seedName, crop.en, crop.seedId, variant.fruitName, variant.plantName, variant.form,
        variant.plantId, variant.fruitId, variant.mutation, cropQuality(variant)?.label));
    return variants.map(variant => ({ crop, variant }));
  }).sort((a, b) => Number(b.variant.inHomepageCodex) - Number(a.variant.inHomepageCodex)) ?? [];
});
const pages = computed(() => Math.ceil(results.value.length / catalogPageSize));
const visible = computed(() => results.value.slice((page.value - 1) * catalogPageSize, page.value * catalogPageSize));
watch([keyword, cropName, form, quality, days], () => { page.value = 1; }, { flush: "sync" });

onLoad(options => {
  const { q, anchor } = pageOptions(options);
  keyword.value = q ?? "";
  loadVersionedData<GardeningData>("gardening").then(data => {
    garden.value = data;
    if (anchor?.startsWith("crop-")) keyword.value = anchor.slice(5);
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
      <view class="toolbar filter-panel">
        <view class="filter-search-row">
          <view class="filter-search-box">
            <input v-model="keyword" class="input-box" placeholder="搜索种子、果实名称或 ID" aria-label="搜索作物" />
          </view>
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
      <text v-if="!garden || !results.length" role="status">{{ failed ? "作物数据加载失败" : garden ? "没有符合条件的作物" : "正在读取作物图鉴…" }}</text>
      <view class="grid compact-grid">
        <CatalogCard v-for="{ crop, variant } in visible" :id="'fruit-' + variant.fruitId" :key="variant.plantId"
          :name="variant.fruitName || variant.plantName" :icon="variant.icon" :tier="cropQuality(variant)?.tier"
          :tier-label="cropQuality(variant)?.label ?? variant.rank" :sub="variant.mutation">
          <template v-if="crop.codexGrowth" #sub>
            <text class="tag tag-xs tag-green" :title="variant.mutation">{{ crop.codexGrowth.maturityDays }}天成熟</text>
            <text class="tag tag-xs tag-gold" :title="crop.source">收获 {{ crop.codexGrowth.harvestRounds }}茬</text>
          </template>
          <template #actions><CollectButton kind="crop-variants" :id="variant.plantId" :alias="{ kind: 'codex', id: variant.fruitId }" /></template>
        </CatalogCard>
      </view>
      <WikiPager :page="page" :pages="pages" :total="results.length" @change="page = $event" />
    </section>
  </WikiShell>
</template>
