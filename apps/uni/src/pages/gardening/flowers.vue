<script setup lang="ts">
import { useCatalogFeed } from "../../shared/catalog-batch";
import { computed, getCurrentInstance, shallowRef, ref, watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { catalogPageSize } from "../../../../../src/lib/catalog-page";
import { compareFilterOptions } from "../../../../../src/lib/filter-config";
import { tagTone } from "../../../../../src/lib/tag-tones";
import CatalogFilters from "../../components/CatalogFilters.vue";
import CatalogCard from "../../components/CatalogCard.vue";
import CollectButton from "../../components/CollectButton.vue";
import CatalogRewards from "../../components/CatalogRewards.vue";
import ItemUsesButton from "../../components/ItemUsesButton.vue";
import ItemUsesDialog from "../../components/ItemUsesDialog.vue";
import WikiButton from "../../components/WikiButton.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiPager from "../../components/WikiPager.vue";
import GuideTools from "../../components/GuideTools.vue";
import WikiShell from "../../components/WikiShell.vue";
import { loadVersionedData } from "../../shared/data";
import { comparePlantSuites, flowerGrowingGuide, flowerName, type Flower, type GardeningData } from "../../shared/gardening";
import { isCollected } from "../../shared/journal";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";
import { facetMatches } from "../../shared/filters";
import { matchesTerms, searchTerms } from "../../shared/search";

const owner = getCurrentInstance()?.proxy ?? undefined;
const flowers = shallowRef<Flower[]>();
const failed = ref(false);
const keyword = ref("");
const useId = ref(0);
const filters = ref<Record<string, string>>({});
const page = ref(1);
const marked = (flower: Flower) => isCollected("flowers", flower.plantId) || isCollected("codex", flower.materialId);
const parseSources = (flower: Flower) => [...new Set(flower.source?.split(/[；;]/).map(s => s.trim().replace(/^铲子挖取获得$/, "挖取").replace(/获得$/, "")).filter(Boolean))];
const sourceMap = computed(() => new Map(flowers.value?.map(flower => [flower, parseSources(flower)])));
const sources = (flower: Flower) => sourceMap.value.get(flower) ?? [];
const cards = computed(() => flowers.value?.map(flower => ({ flower: flower.species, color: flower.color, quality: flower.quality?.label, source: sources(flower).join("、") })) ?? []);
const results = computed(() => {
  const terms = searchTerms(keyword.value);
  const [field, dir] = (filters.value.sort ?? "").split(":");
  const direction = dir === "desc" ? -1 : 1;
  const rows = flowers.value?.filter(flower =>
    facetMatches(filters.value.flower, flower.species) &&
    facetMatches(filters.value.color, flower.color) &&
    facetMatches(filters.value.quality, flower.quality?.label) &&
    facetMatches(filters.value.source, sources(flower)) &&
    (!filters.value.collect || facetMatches(filters.value.collect, marked(flower) ? "done" : "missing")) &&
    matchesTerms(terms, flower.plantName, flower.species, flower.color, flower.quality?.label, flower.source,
      flower.budName, flower.materialName, flower.plantId, flower.materialId, flower.budId ?? undefined)) ?? [];
  if (field === "name") rows.sort((a, b) => direction * a.plantName.localeCompare(b.plantName, "zh-CN"));
  if (field === "quality") rows.sort((a, b) => -direction * compareFilterOptions("flowers", "quality", a.quality?.label ?? "", b.quality?.label ?? ""));
  if (field === "missing") rows.sort((a, b) => direction * (Number(marked(a)) - Number(marked(b))));
  return rows;
});
const { rendered, afterRender, mobile, locate } = useCatalogFeed("flowers", results, page, catalogPageSize, [keyword, filters]);
const pages = computed(() => Math.ceil(results.value.length / catalogPageSize));
watch([keyword, filters], () => { page.value = 1; }, { flush: "sync" });
watch(pages, total => { page.value = Math.min(page.value, Math.max(1, total)); });

// 首次展开后保留输入和分页，收起时不再重新请求。
const toolOpen = ref<boolean>();
function showFlower(id: number) {
  if (!flowers.value) return;
  toolOpen.value = false;
  if (!results.value.some(row => row.materialId === id)) {
    keyword.value = "";
    filters.value = {};
  }
  const index = results.value.findIndex(row => row.materialId === id);
  if (index < 0) return;
  locate(index);
  afterRender(() => scrollToAnchor("flower-" + results.value[index].plantId, owner));
}

onLoad(options => {
  const { q, anchor, tool } = pageOptions(options);
  if (tool === "hair") toolOpen.value = true;
  keyword.value = q ?? "";
  loadVersionedData<GardeningData>("gardening").then(data => {
    flowers.value = [...data.flowers].sort((a, b) => Number(b.flowerInHomepageCodex) - Number(a.flowerInHomepageCodex)
      || (a.flowerInHomepageCodex ? comparePlantSuites(a.suiteId, b.suiteId) : 0) || a.plantId - b.plantId);
    if (anchor) {
      const index = results.value.findIndex(flower => "flower-" + flower.plantId === anchor);
      locate(index);
      afterRender(() => scrollToAnchor(anchor === "crossbreeding" ? "layouts" : anchor, owner));
    }
  }, () => { failed.value = true; });
});

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

const shareOptions = () => ({ path: "/pages/gardening/flowers", title: "花卉图鉴", query: { tool: toolOpen.value ? "hair" : undefined } });
onShareAppMessage(() => shareCard(shareOptions()));
onShareTimeline(() => shareTimeline(shareOptions()));
// #endif
</script>

<template>
  <WikiShell active="/gardening/flowers/" codex>
      <h1 class="sr-only">花卉图鉴</h1>
      <CatalogFilters v-model:query="keyword" v-model:values="filters" kind="flowers" :cards="cards" :total="cards.length" :shown="results.length">
        <template #tools>
          <WikiLink href="/gardening/cultivation/#flower-routes" class="filter-quick-link guide-quick-link">杂交路线</WikiLink>
          <WikiButton class="filter-quick-link" :aria-expanded="!!toolOpen" @click="toolOpen = !toolOpen">染发花材 {{ toolOpen ? '▴' : '▾' }}</WikiButton>
        </template>
        <template #extra>
          <WikiLink href="/gardening/" class="filter-quick-link">← 种植总览</WikiLink>
        </template>
        <WikiPager v-if="!mobile" :page="page" :pages="pages" :total="results.length" top @change="page = $event" />
      </CatalogFilters>
      <CatalogRewards kind="flowers" />
      <view v-if="toolOpen !== undefined" v-show="toolOpen">
        <GuideTools kind="hair" embedded @select="showFlower" />
      </view>
      <text v-if="!flowers" role="status">{{ failed ? '花卉数据加载失败' : '正在读取花卉图鉴…' }}</text>
      <view class="grid compact-grid catalog-list flower-cards">
        <CatalogCard v-for="flower in rendered" :id="'flower-' + flower.plantId" :key="flower.plantId"
          :name="flowerName(flower)" :icon="flower.materialIcon || flower.icon" :tier="flower.quality?.code ?? flower.quality?.tier">
          <template #sub>
            <span v-if="flower.source" class="tag tag-xs" :class="tagTone('source')">来源 {{ sources(flower).join('；') }}</span>
          </template>
          <template #actions>
            <ItemUsesButton :id="flower.materialId" @open="useId = $event" />
            <CollectButton kind="flowers" :id="flower.plantId" :alias="{ kind: 'codex', id: flower.materialId }" />
          </template>
        </CatalogCard>
      </view>
      <WikiPager v-if="!mobile" :page="page" :pages="pages" :total="results.length" @change="page = $event" />
      <view id="layouts" class="detail-sheet layouts-body wiki-stack guide-mobile-extra">
        <text class="wiki-heading" role="heading" aria-level="2">花卉种植技巧</text>
        <text class="wiki-muted">{{ flowerGrowingGuide[0] }}{{ flowerGrowingGuide[2] }}</text>
      </view>
      <ItemUsesDialog v-if="useId" :id="useId" @close="useId = 0" />
  </WikiShell>
</template>
