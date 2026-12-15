<script setup lang="ts">
import { useCatalogFeed } from "../../shared/catalog-batch";
import WikiButton from "../../components/WikiButton.vue";
import { computed, getCurrentInstance, shallowRef, ref, watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { catalogPageHref, catalogPageSize, type CatalogPage } from "../../../../../src/lib/catalog-page";
import { compareFilterOptions, noQualityLabel } from "../../../../../src/lib/filter-config";
import CatalogFilters from "../../components/CatalogFilters.vue";
import CollectButton from "../../components/CollectButton.vue";
import ItemUsesButton from "../../components/ItemUsesButton.vue";
import ItemUsesDialog from "../../components/ItemUsesDialog.vue";
import { itemMark, marked } from "../../shared/item-collection";
import CatalogPrice from "../../components/CatalogPrice.vue";
import CatalogCard from "../../components/CatalogCard.vue";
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
const shop = shallowRef<ShopData>();
const failed = ref(false);
const keyword = ref("");
const useId = ref(0);
const filters = ref<Record<string, string>>({});
const open = ref("");
let showConditions = false;
// #ifdef H5
showConditions = true;
// #endif
const conditionsLabel = showConditions ? '售卖条件' : '';
const filtered = computed(() => Boolean(keyword.value.trim() || Object.values(filters.value).some(Boolean)));
const page = ref<CatalogPage>(1);
const pageHref = (number: number) => catalogPageHref("shop", number);
const cards = computed(() => shop.value?.products.map(row => ({ shelf: row.shelf, quality: row.quality?.label ?? noQualityLabel })) ?? []);
const results = computed(() => {
  const terms = searchTerms(keyword.value);
  const [field, dir] = (filters.value.sort ?? "").split(":");
  const direction = dir === "desc" ? -1 : 1;
  const rows = shop.value?.products.flatMap(product => {
    if (!facetMatches(filters.value.shelf, product.shelf)) return [];
    if (!facetMatches(filters.value.quality, product.quality?.label ?? noQualityLabel)) return [];
    const mark = itemMark(product.itemId);
    if (filters.value.collect && !facetMatches(filters.value.collect, marked(mark) ? "done" : "missing")) return [];
    const offers = product.offers;
    return offers.length && (!terms.length || matchesTerms(terms, product.name, product.shelf, product.itemId,
      ...offers.map(offer => offer.groupId), ...offers.map(offer => offer.rowId)))
      ? [{ ...product, mark, key: product.itemId + ':' + product.shelfId }] : [];
  }) ?? [];
  if (field === "missing") rows.sort((a, b) => direction * (Number(marked(a.mark)) - Number(marked(b.mark))));
  if (field === "name") rows.sort((a, b) => direction * a.name.localeCompare(b.name, "zh-CN"));
  if (field === "price") rows.sort((a, b) => direction * (a.price - b.price));
  if (field === "quality") rows.sort((a, b) => -direction * compareFilterOptions("shop", "quality", a.quality?.label ?? noQualityLabel, b.quality?.label ?? noQualityLabel));
  return rows;
});
const pages = computed(() => Math.ceil(results.value.length / catalogPageSize));
watch(pages, total => { if (page.value !== "all" && page.value > total) page.value = Math.max(1, total); });
const { rendered, afterRender, mobile, locate } = useCatalogFeed("shop", results, page, catalogPageSize, [keyword, filters]);
watch([keyword, filters], () => { if (page.value !== "all") page.value = 1; open.value = ""; }, { flush: "sync" });

onLoad(options => {
  const { q, anchor, page: requested } = pageOptions(options);
  keyword.value = q ?? "";
  page.value = requested === "all" ? "all" : Number(requested) || 1;
  loadVersionedData<ShopData>("shop").then(data => {
    shop.value = data;
    if (!anchor) return;
    const index = results.value.findIndex(product => product.rowIds.includes(Number(anchor)));
    if (index < 0) return;
    const product = results.value[index];
    locate(index);
    open.value = product.key;
    afterRender(() => scrollToAnchor(String(product.rowIds[0]), owner));
  }, () => { failed.value = true; });
});

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

function shareOptions() {
  const current = page.value;
  const includePage = current === "all" || (!filtered.value && Number.isSafeInteger(current) && current > 1);
  return {
    path: "/pages/shop/index", title: "格连商店图鉴",
    query: { page: includePage ? current : undefined },
  };
}
onShareAppMessage(() => shareCard(shareOptions()));
onShareTimeline(() => shareTimeline(shareOptions()));
// #endif
</script>

<template>
  <WikiShell active="/shop/" codex>
      <h1 class="sr-only">格连商店图鉴</h1>
      <CatalogFilters v-model:query="keyword" v-model:values="filters" kind="shop" :cards="cards" :total="cards.length" :shown="results.length">
        <template #tools>
          <WikiLink v-if="!mobile && page === 'all'" class="filter-quick-link" :href="catalogPageHref('shop', 1)">返回分页</WikiLink>
        </template>
        <template #extra>
          <WikiLink href="/mutual/shop/" class="filter-quick-link">互助商店 →</WikiLink>
        </template>
        <WikiPager v-if="!mobile && page !== 'all'" :page="page" :pages="pages" :total="results.length" :href="filtered ? undefined : pageHref"
          top @change="page = $event; open = ''" />
      </CatalogFilters>
      <text v-if="!shop" id="shop-products" class="wiki-muted" role="status">{{ failed ? "商店数据加载失败" : "正在读取格连商店…" }}</text>
      <view class="grid compact-grid catalog-list">
        <CatalogCard v-for="product in rendered" :id="String(product.rowIds[0])" :key="product.key"
          :name="product.name" :icon="product.icon" :tier="product.quality?.tier"
          :tier-label="product.quality?.label ?? noQualityLabel">
          <template #sub>
            <text class="tag tag-xs">{{ product.shelf }}</text>
            <CatalogPrice :value="product.price" />
          </template>
          <template #head-right>
            <view class="entry-actions is-inline">
              <ItemUsesButton :id="product.itemId" @open="useId = $event" />
              <CollectButton :kind="product.mark.kind" :id="product.mark.id" :alias="product.mark.alias" />
            </view>
          </template>
          <WikiButton v-if="showConditions" class="filter-quick-link catalog-mobile" :aria-label="'解锁与' + conditionsLabel" :aria-expanded="open === product.key"
              @click="open = open === product.key ? '' : product.key">{{ open === product.key ? '收起' : conditionsLabel }}</WikiButton>
          <view v-if="showConditions && open === product.key" class="wiki-stack">
            <view v-for="offer in product.offers" :key="offer.rowId">
              <text class="wiki-bold">分组 {{ offer.groupId }} · {{ offer.daily ? "每日刷新" : "固定售卖" }} · {{ offer.price }} 碎钱</text>
              <view v-for="(condition, index) in offer.conditions" :key="index">{{ shopConditionText(condition) }}</view>
            </view>
          </view>
        </CatalogCard>
      </view>
      <WikiPager v-if="!mobile && page !== 'all'" :page="page" :pages="pages" :total="results.length"
        :href="filtered ? undefined : pageHref" @change="page = $event; open = ''" />
      <WikiLink v-if="!mobile && pages > 1" :href="catalogPageHref('shop', page === 'all' ? 1 : 'all')"
        class="filter-quick-link catalog-all-link catalog-mobile">{{ page === 'all' ? '返回分页' : '查看全部' }}</WikiLink>
      <ItemUsesDialog v-if="useId" :id="useId" @close="useId = 0" />
  </WikiShell>
</template>
