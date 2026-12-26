<script setup lang="ts">
import { useCatalogFeed } from "../shared/catalog-batch";
import WikiButton from "./WikiButton.vue";
import { computed, getCurrentInstance, shallowRef, ref, watch } from "vue";
import { catalogPageHref, catalogPageSize, type CatalogPage } from "../../../../src/lib/catalog-page";
import { itemQuality } from "../../../../src/lib/catalog-quality";
import { pillDimensions } from "../../../../src/lib/filter-config";
import CatalogFilters from "./CatalogFilters.vue";
import CatalogRewards from "./CatalogRewards.vue";
import WikiIcon from "./WikiIcon.vue";
import CraftMetrics from "./CraftMetrics.vue";
import { furnitureValue, compareFurnitureValues } from "../../../../src/lib/cooking-value";
import starterPrices from "../../../../src/data/furniture-prices.json";
import CatalogCard from "./CatalogCard.vue";
import CatalogItemSummary from "./CatalogItemSummary.vue";
import CollectButton from "./CollectButton.vue";
import WikiLink from "./WikiLink.vue";
import WikiPager from "./WikiPager.vue";
import WikiShell from "./WikiShell.vue";
import { getCraftBagQty, setCraftBagQty } from "../shared/journal";
import {
  catalogCategory, catalogFacets, catalogOrder, catalogTags, catalogTitles,
  type CatalogItem, type CatalogKind,
} from "../shared/catalog";
import { catalogError, loadManifest, loadVersionedData } from "../shared/data";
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
const items = shallowRef<CatalogItem[]>();
const failed = ref("");
const page = ref<CatalogPage>(options.page === "all" ? "all" : Math.max(1, Number(options.page) || 1));
const keyword = ref(options.q ?? "");
const list = ref(kind === "furniture" && options.layout === "list");
const prices = shallowRef<Record<number, number>>();
const estimates = computed(() => new Map((items.value ?? []).map(item => [item.id, furnitureValue(item, prices.value)])));
const facetKeys = kind === "furniture" ? pillDimensions.furniture : ["category", "quality", "group"];
// 旧分享链接只在初始化时转换，后续筛选与翻页都使用同一份值。
const legacySort: Record<string, string> = { 名称: "name:asc", 品质: "quality:desc", 物品编号: "itemId:asc", 未收藏优先: "missing:asc" };
const legacy: Record<string, string | undefined> = {
  tag: options.tag, source: options.source, category: options.category, quality: options.quality, sort: legacySort[options.order ?? ""],
  collect: options.collect === "已收藏" ? "done" : options.collect === "未收藏" ? "missing" : undefined,
  craftable: options.craft === "可制作" ? "true" : options.craft === "不可制作" ? "false" : undefined,
};
const selection = ref<Record<string, string>>(Object.fromEntries([...facetKeys, "tag", "source", ...(kind === "furniture" ? ["craftable"] : []), "collect", "sort"]
  .map(key => [key, options[`filter-${key}`] ?? legacy[key] ?? ""]).filter(([, value]) => value)));

const cards = computed(() => items.value?.map(catalogFacets) ?? []);
const matching = computed(() => {
  const terms = searchTerms(keyword.value);
  const activeFacets = facetKeys.filter(key => selection.value[key]);
  const matched = (items.value ?? []).filter((item, index) =>
    (!terms.length || matchesTerms(terms, item.name, item.en, item.id, item.setName, item.tag, item.tag2, item.source,
      item.filterValues?.subcategory, item.filterValues?.color, item.filterValues?.material,
      ...item.mats?.map(mat => mat.name) ?? [])) &&
    (!selection.value.tag || catalogTags(item).includes(selection.value.tag)) &&
    (!selection.value.source || item.source === selection.value.source) &&
    activeFacets.every(key => facetMatches(selection.value[key], cards.value[index][key])) &&
    (!selection.value.collect || facetMatches(selection.value.collect, isCollected(kind, item.id) ? "done" : "missing")) &&
    (!selection.value.craftable || facetMatches(selection.value.craftable, String(Boolean(item.craftable)))),
  );
  const [field, dir] = (selection.value.sort ?? "").split(":");
  if (!field || field === "id") return matched; // 索引载入时已按 catalogOrder 排序。
  const direction = dir === "desc" ? -1 : 1;
  return matched.sort((a, b) => {
    if (kind === "furniture" && (field === "price" || field === "cost" || field === "profit" || field === "profitRate")) {
      return compareFurnitureValues(estimates.value.get(a.id)!, estimates.value.get(b.id)!, field, direction) || catalogOrder(a, b);
    }
    if (field === "name") return direction * a.name.localeCompare(b.name, "zh-CN") || catalogOrder(a, b);
    if (field === "quality") return direction * ((a.decorQualityRank ?? -1) - (b.decorQualityRank ?? -1)) || catalogOrder(a, b);
    if (field === "missing") return direction * (Number(isCollected(kind, a.id)) - Number(isCollected(kind, b.id))) || catalogOrder(a, b);
    if (field === "itemId") return direction * (a.id - b.id);
    return catalogOrder(a, b);
  });
});

const pageCount = computed(() => Math.max(1, Math.ceil(matching.value.length / catalogPageSize)));
const currentPage = computed(() => page.value === "all" ? "all" : Math.min(page.value, pageCount.value));
const { rendered, afterRender, mobile, locate } = useCatalogFeed(kind, matching, page, catalogPageSize, [keyword, selection]);
const quantities = computed(() => new Map(rendered.value.filter(item => item.craftable).map(item => [item.id, getCraftBagQty(item.id)])));
watch([keyword, selection], () => { if (page.value !== "all") page.value = 1; }, { flush: "sync" });

function pageHref(next: CatalogPage) {
  const query = [["q", keyword.value], ["layout", list.value ? "list" : ""],
    ...Object.entries(selection.value).map(([key, value]) => [key === "tag" || key === "source" ? key : `filter-${key}`, value])]
    .filter(([, value]) => value).map(([key, value]) => key + "=" + encodeURIComponent(value)).join("&");
  return catalogPageHref(kind, next) + (query ? "?" + query : "");
}

async function load() {
  failed.value = "";
  await loadVersionedData<CatalogItem[]>(kind === "furniture" ? "furnitureIndex" : "appearanceIndex").then(
    async rows => {
      if (kind === "furniture") {
        const manifest = await loadManifest();
        // 已发布的旧索引不含单价。仅在对应资料或内置静态图鉴上使用随包价表。
        if (!manifest.releaseBase || (manifest.releaseSequence === starterPrices.releaseSequence &&
            manifest.dataVersion === String(starterPrices.dataRevision))) prices.value = starterPrices.prices;
      }
      items.value = [...rows].sort(catalogOrder);
    }, error => { failed.value = catalogError(error, "图鉴加载失败"); },
  );
  const focus = Number(options.focus ?? /^item-(\d+)$/.exec(options.anchor ?? "")?.[1]);
  if (!focus || !items.value) return;
  const item = items.value.find(row => row.id === focus);
  if (!item) return;
  let position = matching.value.findIndex(row => row.id === focus);
  if (position < 0) {
    selection.value = selection.value.sort ? { sort: selection.value.sort } : {};
    keyword.value = "";
    position = matching.value.findIndex(row => row.id === focus);
  }
  locate(position);
  afterRender(() => scrollToAnchor("item-" + focus, owner));
}

load();
</script>

<template>
  <WikiShell :active="baseHref" codex>
      <h1 class="sr-only">{{ title }}图鉴</h1>
      <CatalogFilters v-model:list="list" v-model:query="keyword" v-model:values="selection" :kind="kind" :cards="cards"
        :total="items?.length ?? 0" :shown="matching.length">
        <template #tools>
          <WikiLink v-if="kind === 'furniture'" class="filter-quick-link guide-quick-link" href="/guides/decoration/">家装设计</WikiLink>
          <WikiLink v-else class="filter-quick-link catalog-mobile" :href="setsHref">{{ title }}套装 →</WikiLink>
          <WikiLink v-if="!mobile && currentPage === 'all'" class="filter-quick-link" :href="pageHref(1)">返回分页</WikiLink>
        </template>
        <template v-if="kind === 'furniture'" #extra>
          <WikiLink class="filter-quick-link" :href="setsHref">家具套装 →</WikiLink>
        </template>
        <WikiPager v-if="!mobile && currentPage !== 'all'" :page="currentPage" :pages="pageCount" :total="matching.length" :href="pageHref" top />
      </CatalogFilters>
      <CatalogRewards :kind="kind" />
      <view v-if="failed" class="wiki-row"><text>{{ failed }}</text><WikiButton class="wiki-button" @click="load">重试</WikiButton></view>
      <text v-else-if="!items" class="wiki-muted">正在读取图鉴…</text>
      <template v-else>
        <view v-if="!matching.length" class="wiki-muted">没有符合条件的条目</view>
        <view v-if="list && matching.length" class="value-note">成本按材料的基础售价合计，利润率为利润除以成本。缺少报价时显示“—”。</view>
        <view class="grid compact-grid catalog-grid" :class="{ 'furniture-grid': kind === 'furniture', 'value-list': list }">
          <view v-for="item in rendered" :id="'item-' + item.id" :key="item.id" class="catalog-entry">
            <CatalogCard :name="item.name" :icon="item.icon" :tier="itemQuality(item.decorQualityRank)?.tier"
              :tier-label="kind === 'furniture' ? item.group : catalogCategory(item)">
              <template #sub>
                <WikiLink v-if="item.setId && item.setName" class="tag tag-xs tag-link tag-purple" :href="setsHref + item.setId + '/'">{{ item.setName }}</WikiLink>
                <span v-for="property in item.propertyTags" :key="property.text" class="tag tag-xs" :class="property.tone">{{ property.text }}</span>
                <span v-if="kind === 'appearance' && item.daily" class="tag tag-xs tag-gold" :title="item.shopTitle" tabindex="0">每日刷新</span>
              </template>
              <template #head-right>
                <div class="entry-actions is-inline">
                  <WikiButton v-if="item.craftable" type="button" class="entry-icon-btn is-craft" title="加入制作材料清单" aria-label="加入制作材料清单"
                    :class="{ 'has-qty': (quantities.get(item.id) ?? 0) > 0 }" :aria-pressed="(quantities.get(item.id) ?? 0) > 0"
                    @click="setCraftBagQty(item.id, getCraftBagQty(item.id) + 1)">
                    <WikiIcon name="materials" />
                    <span v-if="quantities.get(item.id)" class="icon-qty-badge">{{ quantities.get(item.id) }}</span>
                  </WikiButton>
                  <CollectButton :kind="kind" :id="item.id" />
                </div>
              </template>
              <CraftMetrics v-if="list" :estimate="estimates.get(item.id)" :unavailable="!item.craftable" />
              <CatalogItemSummary :item="item" :kind="kind" />
            </CatalogCard>
          </view>
        </view>
        <WikiPager v-if="!mobile && currentPage !== 'all'" :page="currentPage" :pages="pageCount" :total="matching.length" :href="pageHref" />
        <WikiLink v-if="!mobile && (currentPage === 'all' || pageCount > 1)" class="filter-quick-link catalog-all-link catalog-mobile"
          :href="pageHref(currentPage === 'all' ? 1 : 'all')">{{ currentPage === 'all' ? '返回分页' : '查看全部' }}</WikiLink>
      </template>
  </WikiShell>
</template>

<style scoped>
.catalog-grid { align-items: stretch; }
.catalog-entry { min-width: 0; scroll-margin-top: 12px; }
</style>
