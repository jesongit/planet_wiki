<script setup lang="ts">
import { computed, getCurrentInstance, ref, shallowReactive, watch } from "vue";
import { catalogPageHref, catalogPageRows, catalogPageSize, type CatalogPage } from "../../../../src/lib/catalog-page";
import { itemQuality } from "../../../../src/lib/catalog-quality";
import { pillDimensions } from "../../../../src/lib/filter-config";
import { buildFilterRows } from "../../../../src/lib/filter-options";
// #ifdef H5
import CatalogFilters from "./CatalogFilters.vue";
import WikiIcon from "./WikiIcon.vue";
// #endif
import CatalogCard from "./CatalogCard.vue";
import CatalogItemSummary from "./CatalogItemSummary.vue";
import CollectButton from "./CollectButton.vue";
import FilterPicker from "./FilterPicker.vue";
import SearchField from "./SearchField.vue";
import WikiLink from "./WikiLink.vue";
import WikiPager from "./WikiPager.vue";
import WikiShell from "./WikiShell.vue";
import { getCraftBagQty, setCraftBagQty } from "../shared/journal";
import {
  catalogCategory, catalogFacets, catalogOrder, catalogQuality, catalogTags, catalogTitles, furnitureFacets, uniqueOptions,
  type CatalogDetail, type CatalogItem, type CatalogKind,
} from "../shared/catalog";
import { loadChunk, loadVersionedData } from "../shared/data";
import { isCollected } from "../shared/journal";
import { scrollToAnchor } from "../shared/links";
import { facetMatches } from "../shared/filters";
import { matchesTerms, searchTerms } from "../shared/search";

const props = defineProps<{ kind: CatalogKind; options: Record<string, string | undefined> }>();
const { kind, options } = props;
const owner = getCurrentInstance()!.proxy!;
const title = catalogTitles[kind];
const baseHref = `/${kind}/`;
const setsHref = baseHref + "sets/";
const items = ref<CatalogItem[]>();
const failed = ref(false);
const page = ref<CatalogPage>(options.page === "all" ? "all" : Math.max(1, Number(options.page) || 1));
const keyword = ref(options.q ?? "");
const draft = ref(keyword.value);
const category = ref(options.category ?? "");
const tag = ref(options.tag ?? "");
const source = ref(options.source ?? "");
const quality = ref(options.quality ?? "");
const craft = ref(options.craft ?? "");
const collect = ref(options.collect ?? "");
const order = ref(options.order ?? "");
const facetKeys = kind === "furniture" ? pillDimensions.furniture : ["category", "quality", "group"];
const hasCraftable = kind === "furniture" && buildFilterRows(kind, [], { sort: false })
  .some(row => row.pills.some(pill => "filterKey" in pill && pill.filterKey === "craftable"));
const selection = ref<Record<string, string>>(Object.fromEntries([...facetKeys, ...(hasCraftable ? ["craftable"] : []), "collect", "sort"]
  .map(key => [key, options[`filter-${key}`] ?? ""]).filter(([, value]) => value)));
const orders = ["名称", "品质", "物品编号", "未收藏优先"];
const details = shallowReactive(new Map<number, CatalogDetail>());
const failedChunks = shallowReactive(new Set<number>());

const categories = computed(() => uniqueOptions(items.value?.map(catalogCategory) ?? []));
const tags = computed(() => uniqueOptions(items.value?.flatMap(catalogTags) ?? []));
const sources = computed(() => uniqueOptions(items.value?.map(item => item.source) ?? []));
const qualities = computed(() => uniqueOptions(items.value?.map(catalogQuality) ?? []));
const cards = computed(() => items.value?.map(catalogFacets) ?? []);
// #ifndef H5
const furniturePickers = computed(() => kind === "furniture"
  ? buildFilterRows(kind, cards.value, { sort: false })
    .filter(row => furnitureFacets.some(key => key === row.dim))
    .map(row => ({ key: row.dim, label: row.label, options: row.pills.slice(1).map(pill => pill.val) }))
  : []);
// #endif
const progress = computed(() => {
  const scoped = items.value?.filter(item => item.inHomepageCodex) ?? [];
  return { done: scoped.filter(item => isCollected(kind, item.id)).length, total: scoped.length };
});
const matching = computed(() => {
  const terms = searchTerms(keyword.value);
  const activeFacets = facetKeys.filter(key => selection.value[key]);
  return (items.value ?? []).filter((item, index) =>
    matchesTerms(terms, item.name, item.en, item.id, item.setName, item.tag, item.tag2, item.source,
      item.filterValues?.subcategory, item.filterValues?.color, item.filterValues?.material,
      ...item.mats?.map(mat => mat.name) ?? []) &&
    (!category.value || catalogCategory(item) === category.value) &&
    (!tag.value || catalogTags(item).includes(tag.value)) &&
    (!source.value || item.source === source.value) &&
    (!quality.value || catalogQuality(item) === quality.value) &&
    activeFacets.every(key => facetMatches(selection.value[key], cards.value[index][key])) &&
    (!selection.value.collect || facetMatches(selection.value.collect, isCollected(kind, item.id) ? "done" : "missing")) &&
    (!selection.value.craftable || facetMatches(selection.value.craftable, String(Boolean(item.craftable)))) &&
    (!craft.value || Boolean(item.craftable) === (craft.value === "可制作")) &&
    (!collect.value || isCollected(kind, item.id) === (collect.value === "已收藏")),
  ).sort((a, b) => {
    const [field, dir] = (selection.value.sort ?? "").split(":");
    const direction = dir === "desc" ? -1 : 1;
    if (field === "name") return direction * a.name.localeCompare(b.name, "zh-CN") || catalogOrder(a, b);
    if (field === "quality") return direction * ((a.decorQualityRank ?? -1) - (b.decorQualityRank ?? -1)) || catalogOrder(a, b);
    if (field === "missing") return direction * (Number(isCollected(kind, a.id)) - Number(isCollected(kind, b.id))) || catalogOrder(a, b);
    switch (order.value) {
      case "名称": return a.name.localeCompare(b.name, "zh-CN") || catalogOrder(a, b);
      case "品质": return (b.decorQualityRank ?? -1) - (a.decorQualityRank ?? -1) || catalogOrder(a, b);
      case "物品编号": return a.id - b.id;
      case "未收藏优先": return Number(isCollected(kind, a.id)) - Number(isCollected(kind, b.id)) || catalogOrder(a, b);
      default: return catalogOrder(a, b);
    }
  });
});

const pageCount = computed(() => Math.max(1, Math.ceil(matching.value.length / catalogPageSize)));
const currentPage = computed(() => page.value === "all" ? "all" : Math.min(page.value, pageCount.value));
const shown = computed(() => catalogPageRows(matching.value, currentPage.value));
const chunks = computed(() => [...new Set(shown.value.map(item => item.chunk))].sort((a, b) => a - b).join(","));
async function loadDetail(chunk: number) {
  try {
    const rows = await loadChunk<CatalogDetail[]>(kind, chunk);
    for (const row of rows) details.set(row.id, row);
    failedChunks.delete(chunk);
  } catch {
    failedChunks.add(chunk);
  }
}
watch(chunks, (value, _, onCleanup) => {
  if (!value) return;
  let active = true;
  onCleanup(() => { active = false; });
  void Promise.all(value.split(",").map(chunk => loadDetail(Number(chunk)))).then(() => {
    const anchor = options.anchor ?? (options.focus ? "item-" + options.focus : undefined);
    if (active && anchor) void scrollToAnchor(anchor, owner);
  });
});
const filters = { q: keyword, category, tag, source, quality, craft, collect, order };
watch([...Object.values(filters), selection], () => { if (page.value !== "all") page.value = 1; }, { flush: "sync" });

function pageHref(next: CatalogPage) {
  const query = [...Object.entries(filters).map(([key, ref]) => [key, ref.value]),
    ...Object.entries(selection.value).map(([key, value]) => [`filter-${key}`, value])]
    .filter(([, value]) => value).map(([key, value]) => key + "=" + encodeURIComponent(value)).join("&");
  return catalogPageHref(kind, next) + (query ? "?" + query : "");
}

function cardTags(item: CatalogItem) {
  return uniqueOptions([catalogCategory(item), catalogQuality(item), ...catalogTags(item), item.craftable ? "可制作" : undefined]);
}

async function load() {
  failed.value = false;
  await loadVersionedData<CatalogItem[]>(kind === "furniture" ? "furnitureIndex" : "appearanceIndex").then(
    rows => { items.value = [...rows].sort(catalogOrder); }, () => { failed.value = true; },
  );
  const focus = Number(options.focus ?? /^item-(\d+)$/.exec(options.anchor ?? "")?.[1]);
  if (!focus || !items.value) return;
  const item = items.value.find(row => row.id === focus);
  if (!item) return;
  let position = matching.value.findIndex(row => row.id === focus);
  if (position < 0) {
    selection.value = {};
    for (const [key, value] of Object.entries(filters)) {
      if (key !== "order") value.value = "";
    }
    position = matching.value.findIndex(row => row.id === focus);
  }
  if (page.value !== "all") page.value = Math.floor(position / catalogPageSize) + 1;
  await scrollToAnchor("item-" + focus, owner);
}

load();
</script>

<template>
  <WikiShell :active="baseHref" codex>
      <!-- #ifdef H5 -->
      <h1 class="sr-only">{{ title }}图鉴</h1>
      <CatalogFilters v-model:query="keyword" v-model:values="selection" :kind="kind" :cards="cards"
        :total="items?.length ?? 0" :shown="matching.length">
        <template #tools>
          <WikiLink v-if="kind === 'furniture'" class="filter-quick-link" href="/guides/decoration/">家装设计 →</WikiLink>
          <WikiLink v-if="currentPage === 'all'" class="filter-quick-link" :href="pageHref(1)">返回分页</WikiLink>
        </template>
        <WikiPager v-if="currentPage !== 'all'" :page="currentPage" :pages="pageCount" :total="matching.length" :href="pageHref" top />
      </CatalogFilters>
      <!-- #endif -->
      <!-- #ifndef H5 -->
      <view class="toolbar filter-panel">
        <view class="wiki-row">
          <text class="wiki-title wiki-grow" role="heading" aria-level="1">{{ title }}图鉴</text>
          <WikiLink class="wiki-button" :href="setsHref">{{ title }}套装</WikiLink>
        </view>
        <text v-if="items" class="wiki-muted">拾光收藏 {{ progress.done }} / {{ progress.total }}</text>
        <view class="filter-search-row">
          <SearchField v-model="draft" class="filter-search-box" :label="'搜索' + title"
            :placeholder="'搜索' + title + '、套装或 ID'" @submit="keyword = $event" />
        </view>
        <view class="wiki-row">
          <FilterPicker v-model="category" label="分类" :options="categories" />
          <FilterPicker v-model="tag" label="标签" :options="tags" />
          <FilterPicker v-model="source" label="来源" :options="sources" />
          <FilterPicker v-model="quality" label="品质" :options="qualities" />
          <FilterPicker v-for="picker in furniturePickers" :key="picker.key" :label="picker.label" :options="picker.options"
            :model-value="selection[picker.key] ?? ''" @update:model-value="selection = { ...selection, [picker.key]: $event }" />
          <FilterPicker v-if="kind === 'furniture'" v-model="craft" label="制作" :options="['可制作', '不可制作']" />
          <FilterPicker v-model="collect" label="收藏" :options="['已收藏', '未收藏']" />
          <FilterPicker v-model="order" label="排序" :options="orders" />
        </view>
        <WikiPager v-if="currentPage !== 'all'" :page="currentPage" :pages="pageCount" :total="matching.length"
          :href="pageHref" top />
      </view>
      <!-- #endif -->
      <view v-if="failed" class="wiki-row"><text>图鉴加载失败</text><button class="wiki-button" @click="load">重试</button></view>
      <text v-else-if="!items" class="wiki-muted">正在读取图鉴…</text>
      <template v-else>
        <!-- #ifndef H5 -->
        <view class="wiki-row">
          <text class="wiki-muted wiki-grow">{{ matching.length ? `共 ${matching.length} 件` : "没有符合条件的条目" }}</text>
          <WikiLink v-if="currentPage === 'all'" class="wiki-button" :href="pageHref(1)">返回分页</WikiLink>
          <WikiLink v-else-if="pageCount > 1" class="wiki-button" :href="pageHref('all')">查看全部</WikiLink>
        </view>
        <!-- #endif -->
        <view class="grid compact-grid catalog-grid" :class="{ 'furniture-grid': kind === 'furniture' }">
          <view v-for="item in shown" :id="'item-' + item.id" :key="item.id" class="catalog-entry">
            <!-- #ifdef H5 -->
            <CatalogCard :name="item.name" :icon="item.icon" :tier="itemQuality(item.decorQualityRank)?.tier"
              :tier-label="kind === 'furniture' ? item.group : catalogCategory(item)">
              <template #sub>
                <WikiLink v-if="item.setId && item.setName" class="tag tag-xs tag-link tag-purple" :href="setsHref + item.setId + '/'">{{ item.setName }}</WikiLink>
                <span v-for="property in item.propertyTags" :key="property.text" class="tag tag-xs" :class="property.tone">{{ property.text }}</span>
                <span v-if="kind === 'appearance' && item.daily" class="tag tag-xs tag-gold" :title="item.shopTitle" tabindex="0">每日刷新</span>
              </template>
              <template #head-right>
                <div class="entry-actions is-inline">
                  <button v-if="item.craftable" type="button" class="entry-icon-btn is-craft" title="加入制作材料清单" aria-label="加入制作材料清单"
                    :aria-pressed="getCraftBagQty(item.id) > 0" @click="setCraftBagQty(item.id, getCraftBagQty(item.id) + 1)">
                    <WikiIcon name="materials" />
                    <span v-if="getCraftBagQty(item.id)" class="icon-qty-badge">{{ getCraftBagQty(item.id) }}</span>
                  </button>
                  <CollectButton :kind="kind" :id="item.id" />
                </div>
              </template>
              <CatalogItemSummary :item="item" :kind="kind" :detail="details.get(item.id)" />
              <button v-if="failedChunks.has(item.chunk)" class="btn btn-ghost btn-sm" @click="loadDetail(item.chunk)">重试读取物品资料</button>
            </CatalogCard>
            <!-- #endif -->
            <!-- #ifndef H5 -->
            <CatalogCard :name="item.name" :icon="item.icon" :sub="item.setName || item.en" :tags="cardTags(item)" :tier="itemQuality(item.decorQualityRank)?.tier"
              :tier-label="catalogQuality(item)">
              <template #actions>
                <CollectButton :kind="kind" :id="item.id" />
              </template>
              <view class="wiki-row">
                <button v-if="kind === 'furniture' && item.craftable" class="wiki-button"
                  @click="setCraftBagQty(item.id, getCraftBagQty(item.id) + 1)">
                  {{ getCraftBagQty(item.id) ? '制作清单 ×' + getCraftBagQty(item.id) : '+ 制作清单' }}
                </button>
              </view>
              <CatalogItemSummary :item="item" :kind="kind" :detail="details.get(item.id)" />
              <button v-if="failedChunks.has(item.chunk)" class="wiki-button" @click="loadDetail(item.chunk)">重试读取物品资料</button>
            </CatalogCard>
            <!-- #endif -->
          </view>
        </view>
        <WikiPager v-if="currentPage !== 'all'" :page="currentPage" :pages="pageCount" :total="matching.length" :href="pageHref" />
      </template>
  </WikiShell>
</template>

<style scoped>
.catalog-grid { align-items: stretch; }
.catalog-entry { min-width: 0; scroll-margin-top: 12px; }
</style>
