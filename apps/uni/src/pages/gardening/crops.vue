<script setup lang="ts">
import { computed, getCurrentInstance, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { cropQuality } from "../../../../../src/lib/catalog-quality";
import CropLayouts from "../../components/CropLayouts.vue";
import CatalogCard from "../../components/CatalogCard.vue";
import CollectButton from "../../components/CollectButton.vue";
import FilterPicker from "../../components/FilterPicker.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";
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
    return variants.length ? [{ crop, variants }] : [];
  }) ?? [];
});

onLoad(options => {
  const { q, anchor } = pageOptions(options);
  keyword.value = q ?? "";
  loadVersionedData<GardeningData>("gardening").then(data => {
    garden.value = data;
    if (anchor) scrollToAnchor(anchor, owner);
  }, () => { failed.value = true; });
});
</script>

<template>
  <WikiShell active="/gardening/crops/" codex>
    <view class="wiki-stack">
      <view class="filter-bar wiki-stack">
        <WikiLink href="/gardening/" class="wiki-link">← 种植总览</WikiLink>
        <text class="page-title wiki-title" role="heading" aria-level="1">作物图鉴</text>
        <text v-if="garden" class="wiki-muted">图鉴进度 {{ marked }} / {{ scoped.length }} · {{ garden.crops.length }} 种作物</text>
        <input v-model="keyword" class="wiki-input input-box" placeholder="搜索种子、果实名称或 ID" aria-label="搜索作物" />
        <view class="wiki-row">
          <FilterPicker v-model="cropName" label="作物" :options="garden?.crops.map(crop => crop.seedName) ?? []" />
          <FilterPicker v-model="form" label="形态" :options="formOptions" />
          <FilterPicker v-model="quality" label="品质" :options="qualities" />
          <FilterPicker v-model="days" label="成熟天数" :options="maturityOptions" />
        </view>
      </view>
      <CropLayouts />
      <text v-if="!garden || !results.length" role="status">{{ failed ? "作物数据加载失败" : garden ? "没有符合条件的作物" : "正在读取作物图鉴…" }}</text>
      <view v-for="{ crop, variants } in results" :id="'crop-' + crop.seedId" :key="crop.seedId" class="detail-sheet wiki-stack farming-section">
        <view class="section-head section-title-group">
          <image v-if="crop.icon" class="wiki-thumb" :src="asset(crop.icon)" mode="aspectFit" lazy-load />
          <view class="wiki-grow">
            <text class="wiki-heading" role="heading" aria-level="2">{{ crop.seedName }}</text>
            <view v-if="crop.codexGrowth" class="wiki-muted">成熟 {{ crop.codexGrowth.maturityDays }} 天 · 收获 {{ crop.codexGrowth.harvestRounds }} 轮</view>
            <view v-if="crop.source" class="wiki-muted">{{ crop.source }}</view>
          </view>
        </view>
        <view class="grid compact-grid">
          <CatalogCard v-for="variant in variants" :key="variant.plantId" :name="variant.fruitName || variant.plantName"
            :icon="variant.icon" :tier="cropQuality(variant)?.tier" :tier-label="cropQuality(variant)?.label ?? variant.rank"
            :tags="[variant.form]" :sub="variant.mutation">
            <template #actions><CollectButton kind="crop-variants" :id="variant.plantId" :alias="{ kind: 'codex', id: variant.fruitId }" /></template>
          </CatalogCard>
        </view>
      </view>
    </view>
  </WikiShell>
</template>
