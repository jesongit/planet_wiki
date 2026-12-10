<script setup lang="ts">
import { computed, getCurrentInstance, ref, watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { catalogPageSize } from "../../../../../src/lib/catalog-page";
import CatalogCard from "../../components/CatalogCard.vue";
import CollectButton from "../../components/CollectButton.vue";
import FilterPicker from "../../components/FilterPicker.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiPager from "../../components/WikiPager.vue";
import WikiShell from "../../components/WikiShell.vue";
import { loadVersionedData } from "../../shared/data";
import { flowerGrowingGuide, flowerName, plainPlantText, type Flower, type GardeningData } from "../../shared/gardening";
import { isCollected } from "../../shared/journal";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";
import { matchesTerms, searchTerms } from "../../shared/search";

const owner = getCurrentInstance()?.proxy;
const flowers = ref<Flower[]>();
const failed = ref(false);
const keyword = ref("");
const species = ref("");
const color = ref("");
const quality = ref("");
const collection = ref("");
const page = ref(1);
const marked = (flower: Flower) => isCollected("flowers", flower.plantId) || isCollected("codex", flower.materialId);
const scoped = computed(() => flowers.value?.filter(flower => flower.flowerInHomepageCodex) ?? []);
const options = computed(() => {
  const rows = flowers.value ?? [];
  return {
    species: [...new Set(rows.map(flower => flower.species))],
    color: [...new Set(rows.map(flower => flower.color).filter(Boolean))],
    quality: [...new Set(rows.flatMap(flower => flower.quality?.label ?? []))],
  };
});
const results = computed(() => {
  const terms = searchTerms(keyword.value);
  return flowers.value?.filter(flower =>
    (!species.value || flower.species === species.value) &&
    (!color.value || flower.color === color.value) &&
    (!quality.value || flower.quality?.label === quality.value) &&
    (!collection.value || marked(flower) === (collection.value === "已收集")) &&
    matchesTerms(terms, flower.plantName, flower.species, flower.color, flower.quality?.label, flower.source,
      flower.budName, flower.materialName, flower.plantId, flower.materialId, flower.budId ?? undefined)) ?? [];
});
const visible = computed(() => results.value.slice((page.value - 1) * catalogPageSize, page.value * catalogPageSize));
const pages = computed(() => Math.ceil(results.value.length / catalogPageSize));
watch([keyword, species, color, quality, collection], () => { page.value = 1; }, { flush: "sync" });

onLoad(options => {
  const { q, anchor } = pageOptions(options);
  keyword.value = q ?? "";
  loadVersionedData<GardeningData>("gardening").then(data => {
    flowers.value = [...data.flowers].sort((a, b) => Number(b.flowerInHomepageCodex) - Number(a.flowerInHomepageCodex));
    if (anchor) {
      const index = results.value.findIndex(flower => "flower-" + flower.plantId === anchor);
      if (index >= 0) page.value = Math.floor(index / catalogPageSize) + 1;
      scrollToAnchor(anchor === "crossbreeding" ? "layouts" : anchor, owner);
    }
  }, () => { failed.value = true; });
});
</script>

<template>
  <WikiShell active="/gardening/flowers/" codex>
    <view class="wiki-stack">
      <view class="filter-bar wiki-stack">
        <WikiLink href="/gardening/" class="wiki-link">← 种植总览</WikiLink>
        <text class="page-title wiki-title" role="heading" aria-level="1">花卉图鉴</text>
        <text v-if="flowers" class="wiki-muted">图鉴进度 {{ scoped.filter(marked).length }} / {{ scoped.length }}</text>
        <input v-model="keyword" class="wiki-input input-box" placeholder="搜索花株、花苞、花材或来源" aria-label="搜索花卉" />
        <view class="wiki-row">
          <FilterPicker v-model="species" label="品种" :options="options.species" />
          <FilterPicker v-model="color" label="颜色" :options="options.color" />
          <FilterPicker v-model="quality" label="品质" :options="options.quality" />
          <FilterPicker v-model="collection" label="收藏" :options="['已收集', '未收集']" />
        </view>
        <WikiPager :page="page" :pages="pages" :total="results.length" top @change="page = $event" />
      </view>
      <view id="layouts" class="detail-sheet layouts-body wiki-stack">
        <text class="wiki-heading" role="heading" aria-level="2">花卉种植技巧</text>
        <text class="wiki-muted">{{ flowerGrowingGuide[0] }}{{ flowerGrowingGuide[2] }}</text>
        <WikiLink href="/gardening/cultivation/#flower-routes" class="wiki-link">查看花卉杂交路线 →</WikiLink>
      </view>
      <text role="status" class="wiki-muted">{{ failed ? "花卉数据加载失败" : flowers ? `${results.length} / ${flowers.length} 条` : "正在读取花卉图鉴…" }}</text>
      <view class="grid compact-grid">
        <CatalogCard v-for="flower in visible" :id="'flower-' + flower.plantId" :key="flower.plantId"
          :name="flowerName(flower)" :icon="flower.icon" :tier="flower.quality?.tier" :tier-label="flower.quality?.label"
          :tags="[flower.species, flower.color].filter(Boolean)" tags-in-header>
          <template #actions><CollectButton kind="flowers" :id="flower.plantId" :alias="{ kind: 'codex', id: flower.materialId }" /></template>
          <text v-if="flower.source" class="tag tag-green">{{ flower.source }}</text>
          <text v-if="flower.budName" class="card-sub">花苞 {{ flower.budName }}</text>
          <text v-if="flower.harvestNote" class="card-desc wiki-copy">{{ plainPlantText(flower.harvestNote) }}</text>
        </CatalogCard>
      </view>
      <WikiPager :page="page" :pages="pages" :total="results.length" @change="page = $event" />
    </view>
  </WikiShell>
</template>
