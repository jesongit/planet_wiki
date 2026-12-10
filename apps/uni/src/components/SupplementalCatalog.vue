<script setup lang="ts">
import { computed, getCurrentInstance, ref, watch } from "vue";
import { sections } from "../../../../src/lib/navigation";
import type { CatalogSource, SupplementalCatalogEntry, SupplementalCatalogKind } from "../../../../src/lib/supplemental-catalogs";
import { asset } from "../shared/assets";
import { loadVersionedData } from "../shared/data";
import { scrollToAnchor } from "../shared/links";
import { matchesTerms, searchTerms } from "../shared/search";
import CatalogCard from "./CatalogCard.vue";
import CollectButton from "./CollectButton.vue";
import FilterPicker from "./FilterPicker.vue";
import WikiLink from "./WikiLink.vue";
import WikiPager from "./WikiPager.vue";
import WikiShell from "./WikiShell.vue";

interface Entry extends SupplementalCatalogEntry {
  anchor: string;
  anchors?: string[];
  offerId?: number;
  price?: number;
  currency?: string;
  channel?: string;
  sources?: CatalogSource[];
  quality?: { tier: string; label: string };
}

type CatalogKind = SupplementalCatalogKind | "actions" | "bazaar-shop" | "design-cards" | "loomix-shopping";
const props = defineProps<{ kind: CatalogKind; query?: string; anchor?: string }>();
const owner = getCurrentInstance()?.proxy;
const rows = ref<Entry[]>([]);
const keyword = ref("");
const category = ref("");
const group = ref("");
const quality = ref("");
const page = ref(1);
const status = ref("");
const open = ref("");
const size = 48;
const href = computed(() => "/" + props.kind + "/");
const title = computed(() => sections.find(([, path]) => path === href.value)?.[0]);
function cardId(anchor: string) {
  // #ifdef H5
  return anchor;
  // #endif
  // #ifndef H5
  return encodeURIComponent(anchor).replace(/%/g, "_");
  // #endif
}
const tracksCollection = computed(() => ["actions", "design-cards", "titles"].includes(props.kind));
const groups = computed(() => [...new Set(rows.value.flatMap(item => item.category === "印花" && item.group ? [item.group] : []))]);
const qualities = computed(() => [...new Set(rows.value.flatMap(item => item.quality ? [item.quality.label] : []))]);
const categories = computed(() => [...new Set(rows.value.map(item => item.category).filter(Boolean))]);
const results = computed(() => {
  const terms = searchTerms(keyword.value);
  return rows.value.filter(row => (!category.value || row.category === category.value)
    && (!group.value || (row.category === "印花" && row.group === group.value))
    && (!quality.value || row.quality?.label === quality.value)
    && matchesTerms(terms, row.id, row.itemId, row.offerId, row.name, row.en, row.desc, row.source, row.group, row.relatedLabel,
      ...row.sources?.map(source => source.text) ?? [], ...row.rewards?.map(reward => reward.name) ?? []));
});
const visible = computed(() => results.value.slice((page.value - 1) * size, page.value * size));
watch([keyword, category, group, quality], () => { page.value = 1; }, { flush: "sync" });

watch(() => props.kind, async kind => {
  if (!kind) return;
  status.value = "正在读取图鉴…";
  keyword.value = props.query ?? "";
  rows.value = await loadVersionedData<Entry[]>(kind).catch(() => {
    status.value = "图鉴加载失败";
    return [];
  });
  if (rows.value.length) status.value = "";
  const index = results.value.findIndex(row => row.anchor === props.anchor || Boolean(props.anchor && row.anchors?.includes(props.anchor)));
  if (index >= 0) {
    const row = results.value[index];
    page.value = Math.floor(index / size) + 1;
    open.value = row.anchor;
    await scrollToAnchor(cardId(row.anchor), owner);
  }
}, { immediate: true });

function go(next: number) {
  page.value = next;
  scrollToAnchor("supplemental-filters", owner);
}
</script>

<template>
  <WikiShell :active="href">
    <view class="wiki-stack">
      <h1 class="sr-only">{{ title }}</h1>
      <view id="supplemental-filters" class="toolbar filter-panel">
        <view class="filter-search-row">
          <view class="filter-search-box"><input v-model="keyword" class="input-box" placeholder="搜索名称、编号或来源" /></view>
          <text class="count-badge">{{ status || '共 ' + results.length + ' 条' }}</text>
        </view>
        <view class="wiki-row">
          <FilterPicker v-if="categories.length > 1" v-model="category" label="分类" :options="categories" />
          <FilterPicker v-if="groups.length" v-model="group" label="印花套组" :options="groups" />
          <FilterPicker v-if="qualities.length" v-model="quality" label="品质" :options="qualities" />
        </view>
        <WikiPager :page="page" :pages="Math.ceil(results.length / size)" :total="results.length" top @change="go" />
      </view>
      <view class="grid compact-grid">
        <CatalogCard v-for="item in visible" :id="cardId(item.anchor)" :key="item.anchor" :name="item.name" :icon="item.icon"
          :sub="item.en" :tier="item.quality?.tier" :tier-label="item.quality?.label"
          :tags="[item.category, item.group, item.channel].filter((tag): tag is string => Boolean(tag))" tags-in-header>
          <template v-if="tracksCollection" #actions><CollectButton :kind="kind" :id="item.id" /></template>
          <view v-if="item.desc || item.source || item.sources?.length || item.relatedHref || item.price !== undefined || item.rewards?.length" class="catalog-card-details">
            <text v-if="item.desc" class="card-desc">{{ item.desc }}</text>
            <text v-if="item.source" class="card-source-line">{{ item.source }}</text>
            <WikiLink v-for="source in item.sources" :key="source.text" :href="source.href" class="wiki-link">{{ source.text }}</WikiLink>
            <WikiLink v-if="item.relatedHref" :href="item.relatedHref" class="wiki-link">{{ item.relatedLabel }}</WikiLink>
            <text v-if="item.price !== undefined">{{ item.price }} {{ item.currency }}</text>
            <template v-if="item.rewards?.length">
              <button class="wiki-button" @click="open = open === item.anchor ? '' : item.anchor">
                {{ open === item.anchor ? '收起奖励' : '查看奖励' }}{{ item.choiceCount ? ' · 抽取 ' + item.choiceCount + ' 项' : '' }}
              </button>
              <view v-if="open === item.anchor" class="wiki-stack">
                <view v-for="reward in item.rewards" :key="reward.id" class="wiki-row">
                  <image v-if="reward.icon" :src="asset(reward.icon)" class="thumb-sm" mode="aspectFit" lazy-load />
                  <text>{{ reward.name }} ×{{ reward.qty }}</text>
                </view>
              </view>
            </template>
          </view>
        </CatalogCard>
      </view>
      <WikiPager :page="page" :pages="Math.ceil(results.length / size)" :total="results.length" @change="go" />
    </view>
  </WikiShell>
</template>

<style scoped>
.catalog-card-details { display: grid; justify-items: start; gap: 4px; min-width: 0; overflow-wrap: anywhere; }
</style>
