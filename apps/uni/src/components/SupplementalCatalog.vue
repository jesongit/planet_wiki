<script setup lang="ts">
import { computed, getCurrentInstance, ref, watch } from "vue";
import { names } from "../../../../src/lib/filter-config";
import { sections } from "../../../../src/lib/navigation";
import { groundPlantingOrder, type CatalogSource, type SupplementalCatalogEntry, type SupplementalCatalogKind } from "../../../../src/lib/supplemental-catalogs";
import { asset } from "../shared/assets";
import { loadVersionedData } from "../shared/data";
import { scrollToAnchor } from "../shared/links";
import { facetMatches } from "../shared/filters";
import { matchesTerms, searchTerms } from "../shared/search";
import CatalogCard from "./CatalogCard.vue";
// #ifdef H5
import CatalogFilters from "./CatalogFilters.vue";
import CatalogPrice from "./CatalogPrice.vue";
// #endif
import CollectButton from "./CollectButton.vue";
import FilterPicker from "./FilterPicker.vue";
import SearchField from "./SearchField.vue";
import WikiLink from "./WikiLink.vue";
import WikiPager from "./WikiPager.vue";
import WikiShell from "./WikiShell.vue";
import { isCollected } from "../shared/journal";

interface Entry extends SupplementalCatalogEntry {
  anchor: string;
  anchors?: string[];
  offerId?: number;
  price?: number;
  currency?: "街乐果冻" | "足迹";
  tag?: string;
  channel?: string;
  sources?: CatalogSource[];
  quality?: { tier: string; label: string };
}

type CatalogKind = SupplementalCatalogKind | "actions" | "bazaar-shop" | "design-cards" | "loomix-shopping";
const props = defineProps<{ kind: CatalogKind; query?: string; anchor?: string }>();
const owner = getCurrentInstance()?.proxy;
const rows = ref<Entry[]>([]);
const keyword = ref("");
const draft = ref(keyword.value);
const category = ref("");
const planting = ref("");
const group = ref("");
const quality = ref("");
const filters = ref<Record<string, string>>({});
const page = ref(1);
const status = ref("");
const open = ref("");
const size = computed(() => {
  // #ifdef H5
  if (props.kind === "gift-boxes") return Math.max(48, rows.value.length);
  // #endif
  return 48;
});
const href = computed(() => "/" + props.kind + "/");
const filterKind = computed(() => props.kind === "loomix-shopping" ? "tv-shopping" : props.kind);
const printSet = (row: Entry) => row.category === "印花" ? row.group : undefined;
const cards = computed(() => rows.value.map(row => ({
  category: row.category, planting: row.planting, set: printSet(row), quality: row.quality?.label,
})));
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
const plantings = computed(() => groundPlantingOrder.filter(option => rows.value.some(row => row.planting === option)));
const groups = computed(() => [...new Set(rows.value.flatMap(item => printSet(item) || []))]);
const qualities = computed(() => [...new Set(rows.value.flatMap(item => item.quality ? [item.quality.label] : []))]);
const categories = computed(() => [...new Set(rows.value.map(item => item.category).filter(Boolean))]);
const results = computed(() => {
  const terms = searchTerms(keyword.value);
  const [field, dir] = (filters.value.sort ?? "").split(":");
  const direction = dir === "desc" ? -1 : 1;
  const matched = rows.value.filter(row => (!category.value || row.category === category.value)
    && (!group.value || printSet(row) === group.value)
    && (!quality.value || row.quality?.label === quality.value)
    && facetMatches(filters.value.category, row.category)
    && facetMatches(filters.value.planting || planting.value, row.planting)
    && facetMatches(filters.value.quality, row.quality?.label)
    && facetMatches(filters.value.set, printSet(row))
    && (!filters.value.collect || facetMatches(filters.value.collect, isCollected(props.kind, row.id) ? "done" : "missing"))
    && matchesTerms(terms, row.id, row.itemId, row.offerId, row.name, row.en, row.desc, row.source, row.group, row.relatedLabel,
      ...row.sources?.map(source => source.text) ?? [], ...row.rewards?.map(reward => reward.name) ?? []));
  if (field === "name") matched.sort((a, b) => direction * a.name.localeCompare(b.name, "zh-CN"));
  if (field === "price") matched.sort((a, b) => direction * ((a.price ?? 0) - (b.price ?? 0)));
  if (field === "missing") matched.sort((a, b) => direction * (Number(isCollected(props.kind, a.id)) - Number(isCollected(props.kind, b.id))));
  return matched;
});
const visible = computed(() => results.value.slice((page.value - 1) * size.value, page.value * size.value));
watch([keyword, category, planting, group, quality, filters], () => { page.value = 1; }, { flush: "sync" });

watch(() => props.kind, async kind => {
  if (!kind) return;
  status.value = "正在读取图鉴…";
  draft.value = keyword.value = props.query ?? "";
  rows.value = await loadVersionedData<Entry[]>(kind).catch(() => {
    status.value = "图鉴加载失败";
    return [];
  });
  if (rows.value.length) status.value = "";
  const index = results.value.findIndex(row => row.anchor === props.anchor || Boolean(props.anchor && row.anchors?.includes(props.anchor)));
  if (index >= 0) {
    const row = results.value[index];
    page.value = Math.floor(index / size.value) + 1;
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
      <h1 class="sr-only">{{ title }}</h1>
      <!-- #ifdef H5 -->
      <CatalogFilters id="supplemental-filters" v-model:query="keyword" v-model:values="filters"
        :kind="filterKind" :cards="cards" :total="rows.length" :shown="results.length">
        <WikiPager :page="page" :pages="Math.ceil(results.length / size)" :total="results.length" top @change="go" />
      </CatalogFilters>
      <p v-if="status" class="wiki-muted">{{ status }}</p>
      <div class="grid compact-grid supplemental-grid">
        <CatalogCard v-for="item in visible" :id="cardId(item.anchor)" :key="item.anchor" :name="item.name" :icon="item.icon"
          :tier="item.quality?.tier" :tier-label="item.tag || (item.category !== title ? item.category : undefined)"
          :href="['design-cards', 'bazaar-shop'].includes(kind) ? item.relatedHref : undefined">
          <template #sub>
            <CatalogPrice v-if="item.price !== undefined" :value="item.price" :currency="item.currency" />
            <span v-if="item.channel" class="tag tag-xs tag-blue">{{ item.channel }}</span>
            <span v-if="item.price !== undefined || item.group" class="tag tag-xs tag-purple">{{ item.group || item.category }}</span>
            <span v-if="item.planting" class="tag tag-xs">{{ item.planting }}</span>
            <span v-if="kind === 'design-cards' && item.relatedLabel" class="tag tag-xs tag-blue">{{ item.relatedLabel }}</span>
            <span v-if="item.source" class="tag tag-xs tag-green catalog-source-tag">{{ item.source }}</span>
            <WikiLink v-if="!item.source && item.relatedLabel && item.relatedHref && !['design-cards', 'bazaar-shop'].includes(kind)"
              :href="item.relatedHref" class="tag tag-xs tag-green tag-link catalog-source-tag">{{ item.relatedLabel }}</WikiLink>
            <WikiLink v-for="source in item.sources" :key="source.text" :href="source.href" class="tag tag-xs tag-green catalog-source-tag"
              :class="{ 'tag-link': source.href }">{{ source.text }}</WikiLink>
            <span v-if="kind === 'actions' && !item.sources?.length" class="tag tag-xs">获取方式待确认</span>
          </template>
          <template v-if="tracksCollection" #head-right><div class="entry-actions is-inline"><CollectButton :kind="kind" :id="item.id" /></div></template>
          <p v-if="item.desc" class="catalog-description">{{ item.desc }}</p>
          <template v-if="item.rewards">
            <details v-if="item.rewards?.length" class="catalog-rewards" :open="open === item.anchor || undefined">
              <summary>{{ item.choiceCount ? `可自选 ${item.choiceCount} 项` : '可能开出的物品' }}（{{ item.rewards.length }} 个选项）</summary>
              <ul class="mat-list">
                <li v-for="reward in item.rewards" :key="reward.id" class="mat-pill mat-pill-sm">
                  <img v-if="reward.icon" class="pill-icon" :src="asset(reward.icon)" alt="" loading="lazy" />
                  {{ reward.name }} <strong>×{{ reward.qty }}</strong>
                </li>
              </ul>
            </details>
            <p v-else class="catalog-source">奖池内容待确认</p>
          </template>
          <span v-for="anchor in item.anchors?.slice(1)" :id="anchor" :key="anchor" class="supplemental-anchor" aria-hidden="true" />
        </CatalogCard>
      </div>
      <!-- #endif -->
      <!-- #ifndef H5 -->
      <view id="supplemental-filters" class="toolbar filter-panel">
        <view class="filter-search-row">
          <SearchField v-model="draft" class="filter-search-box" label="搜索名称、编号或来源" @submit="keyword = $event" />
          <text class="count-badge">{{ status || '共 ' + results.length + ' 条' }}</text>
        </view>
        <view class="wiki-row">
          <FilterPicker v-if="categories.length > 1" v-model="category" label="分类" :options="categories" />
          <FilterPicker v-if="plantings.length > 1" v-model="planting" :label="names.planting" :options="plantings" />
          <FilterPicker v-if="groups.length" v-model="group" label="印花套组" :options="groups" />
          <FilterPicker v-if="qualities.length" v-model="quality" label="品质" :options="qualities" />
        </view>
        <WikiPager :page="page" :pages="Math.ceil(results.length / size)" :total="results.length" top @change="go" />
      </view>
      <view class="grid compact-grid">
        <CatalogCard v-for="item in visible" :id="cardId(item.anchor)" :key="item.anchor" :name="item.name" :icon="item.icon"
          :sub="item.en" :tier="item.quality?.tier" :tier-label="item.quality?.label"
          :tags="[item.category, item.group, item.channel, item.planting].filter((tag): tag is string => Boolean(tag))" tags-in-header>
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
      <!-- #endif -->
      <WikiPager :page="page" :pages="Math.ceil(results.length / size)" :total="results.length" @change="go" />
  </WikiShell>
</template>

<style scoped>
.catalog-card-details { display: grid; justify-items: start; gap: 4px; min-width: 0; overflow-wrap: anywhere; }
.supplemental-grid :deep(.card-sub-tags .catalog-source-tag.tag) { white-space: normal; overflow-wrap: anywhere; }
.supplemental-grid :deep(.card) { position: relative; }
.supplemental-anchor { position: absolute; top: 0; }
.catalog-description, .catalog-source { margin: 6px 0 0; color: var(--ink-2); font-size: 12px; overflow-wrap: anywhere; white-space: pre-line; }
.catalog-source { color: var(--ink-3); }
.catalog-rewards { margin-top: 8px; color: var(--ink-2); font-size: 12px; }
.catalog-rewards summary { cursor: pointer; }
.catalog-rewards .mat-list { padding: 0; list-style: none; }
</style>
