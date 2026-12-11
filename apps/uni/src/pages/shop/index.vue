<script setup lang="ts">
import { computed, getCurrentInstance, ref, watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { catalogPageHref, catalogPageSize, catalogPageRows, type CatalogPage } from "../../../../../src/lib/catalog-page";
import { compareFilterOptions, noQualityLabel } from "../../../../../src/lib/filter-config";
// #ifdef H5
import CatalogFilters from "../../components/CatalogFilters.vue";
import CatalogPrice from "../../components/CatalogPrice.vue";
// #endif
import CatalogCard from "../../components/CatalogCard.vue";
import FilterPicker from "../../components/FilterPicker.vue";
import SearchField from "../../components/SearchField.vue";
import WikiPager from "../../components/WikiPager.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
import { loadVersionedData } from "../../shared/data";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";
import { facetMatches } from "../../shared/filters";
import { matchesTerms, searchTerms } from "../../shared/search";
import { shopConditionText, type ShopData } from "../../shared/shop";

const owner = getCurrentInstance()?.proxy;
const shop = ref<ShopData>();
const failed = ref(false);
const keyword = ref("");
const draft = ref(keyword.value);
const shelf = ref(0);
const group = ref("");
const filters = ref<Record<string, string>>({});
const open = ref("");
const filtered = computed(() => Boolean(keyword.value.trim() || shelf.value || group.value || Object.values(filters.value).some(Boolean)));
const page = ref<CatalogPage>(1);
const pageHref = (number: number) => catalogPageHref("shop", number);
const groups = computed(() => shop.value?.groups.filter(entry => !shelf.value || entry.shelfId === shelf.value) ?? []);
const cards = computed(() => shop.value?.products.map(row => ({ shelf: row.shelf, quality: row.quality?.label ?? noQualityLabel })) ?? []);
const results = computed(() => {
  const terms = searchTerms(keyword.value);
  const [field, dir] = (filters.value.sort ?? "").split(":");
  const direction = dir === "desc" ? -1 : 1;
  const rows = shop.value?.products.flatMap(product => {
    if (shelf.value && shelf.value !== product.shelfId) return [];
    if (!facetMatches(filters.value.shelf, product.shelf)) return [];
    if (!facetMatches(filters.value.quality, product.quality?.label ?? noQualityLabel)) return [];
    const offers = group.value ? product.offers.filter(offer => String(offer.groupId) === group.value) : product.offers;
    return offers.length && matchesTerms(terms, product.name, product.shelf, product.itemId,
      ...offers.map(offer => offer.groupId), ...offers.map(offer => offer.rowId))
      ? [{ ...product, offers, key: product.itemId + ':' + product.shelfId }] : [];
  }) ?? [];
  if (field === "name") rows.sort((a, b) => direction * a.name.localeCompare(b.name, "zh-CN"));
  if (field === "price") rows.sort((a, b) => direction * (a.price - b.price));
  if (field === "quality") rows.sort((a, b) => -direction * compareFilterOptions("shop", "quality", a.quality?.label ?? noQualityLabel, b.quality?.label ?? noQualityLabel));
  return rows;
});
const pages = computed(() => Math.ceil(results.value.length / catalogPageSize));
const visible = computed(() => catalogPageRows(results.value, page.value));
watch([keyword, shelf, group, filters], () => { if (page.value !== "all") page.value = 1; open.value = ""; }, { flush: "sync" });

function selectShelf(id: number) {
  shelf.value = id;
  group.value = "";
}

onLoad(options => {
  const { q, anchor, page: requested } = pageOptions(options);
  draft.value = keyword.value = q ?? "";
  page.value = requested === "all" ? "all" : Number(requested) || 1;
  loadVersionedData<ShopData>("shop").then(data => {
    shop.value = data;
    if (!anchor) return;
    const index = results.value.findIndex(product => product.rowIds.includes(Number(anchor)));
    if (index < 0) return;
    const product = results.value[index];
    if (page.value !== "all") page.value = Math.floor(index / catalogPageSize) + 1;
    open.value = product.key;
    scrollToAnchor(String(product.rowIds[0]), owner);
  }, () => { failed.value = true; });
});
</script>

<template>
  <WikiShell active="/shop/" codex>
      <h1 class="sr-only">格连商店图鉴</h1>
      <!-- #ifdef H5 -->
      <CatalogFilters v-model:query="keyword" v-model:values="filters" kind="shop" :cards="cards" :total="cards.length" :shown="results.length">
        <template #tools>
          <WikiLink v-if="page === 'all'" class="filter-quick-link" :href="catalogPageHref('shop', 1)">返回分页</WikiLink>
        </template>
        <WikiPager v-if="page !== 'all'" :page="page" :pages="pages" :total="results.length" :href="filtered ? undefined : pageHref"
          top @change="page = $event; open = ''" />
      </CatalogFilters>
      <!-- #endif -->
      <!-- #ifndef H5 -->
      <view class="toolbar filter-panel">
        <view class="filter-search-row">
          <SearchField v-model="draft" class="filter-search-box" label="搜索格连商店商品"
            placeholder="搜索商品名称、编号或分组" @submit="keyword = $event" />
          <WikiLink href="/mutual/shop/" class="filter-quick-link">互助商店 →</WikiLink>
        </view>
        <view v-if="shop" class="wiki-stack">
          <view class="wiki-row" role="group" aria-label="货架">
            <button class="wiki-button" :class="{ 'wiki-button-active': !shelf }" :aria-pressed="!shelf" @click="selectShelf(0)">全部货架</button>
            <button v-for="entry in shop.shelves" :key="entry.id" class="wiki-button"
              :class="{ 'wiki-button-active': shelf === entry.id }" :aria-pressed="shelf === entry.id"
              @click="selectShelf(entry.id)">{{ entry.title }}</button>
          </view>
          <view class="wiki-row">
            <FilterPicker v-model="group" label="分组" :options="groups.map(entry => String(entry.id))" />
            <text class="wiki-muted">{{ groups.length }} / {{ shop.groups.length }} 个分组</text>
          </view>
          <view v-if="group" class="wiki-row">
            <text v-for="entry in groups.find(entry => String(entry.id) === group)?.pages" :key="entry.id" class="wiki-tag">
              售卖页 {{ entry.id }} · {{ entry.daily ? "每日刷新" : "固定售卖" }}
            </text>
          </view>
        </view>
        <WikiPager v-if="page !== 'all'" :page="page" :pages="pages" :total="results.length" :href="filtered ? undefined : pageHref"
          top @change="page = $event; open = ''" />
      </view>
      <!-- #endif -->
      <text v-if="!shop" id="shop-products" class="wiki-muted" role="status">{{ failed ? "商店数据加载失败" : "正在读取格连商店…" }}</text>
      <view class="grid compact-grid">
        <CatalogCard v-for="product in visible" :id="String(product.rowIds[0])" :key="product.key"
          :name="product.name" :href="product.href" :icon="product.icon" :tier="product.quality?.tier"
          :tier-label="product.quality?.label ?? noQualityLabel">
          <!-- #ifdef H5 -->
          <template #sub><span class="tag tag-xs">{{ product.shelf }}</span><CatalogPrice :value="product.price" /></template>
          <!-- #endif -->
          <!-- #ifndef H5 -->
          <template #sub><text class="tag tag-xs">{{ product.shelf }}</text></template>
          <view class="wiki-row shop-card-tools">
            <text class="compact-meta-line">参考价 {{ group ? Math.min(...product.offers.map(offer => offer.price)) : product.price }} 碎钱</text>
            <button class="wiki-button" :aria-expanded="open === product.key" @click="open = open === product.key ? '' : product.key">解锁与售卖条件</button>
          </view>
          <!-- #endif -->
          <view v-if="open === product.key" class="wiki-stack">
            <view v-for="offer in product.offers" :key="offer.rowId">
              <text class="wiki-bold">分组 {{ offer.groupId }} · {{ offer.daily ? "每日刷新" : "固定售卖" }} · {{ offer.price }} 碎钱</text>
              <view v-for="(condition, index) in offer.conditions" :key="index">{{ shopConditionText(condition) }}</view>
            </view>
          </view>
        </CatalogCard>
      </view>
      <WikiPager v-if="page !== 'all'" :page="page" :pages="pages" :total="results.length"
        :href="filtered ? undefined : pageHref" @change="page = $event; open = ''" />
      <!-- #ifndef H5 -->
      <WikiLink v-if="pages > 1" :href="catalogPageHref('shop', page === 'all' ? 1 : 'all')"
        class="filter-quick-link shop-all">{{ page === 'all' ? '返回分页' : '查看全部' }}</WikiLink>
      <!-- #endif -->
  </WikiShell>
</template>

<style scoped>
.shop-card-tools, .shop-all { align-self: start; }
.shop-card-tools .wiki-button { padding-block: 2px; }
</style>
