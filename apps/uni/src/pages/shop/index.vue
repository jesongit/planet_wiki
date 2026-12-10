<script setup lang="ts">
import { computed, getCurrentInstance, ref, watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import CatalogCard from "../../components/CatalogCard.vue";
import FilterPicker from "../../components/FilterPicker.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
import { loadVersionedData } from "../../shared/data";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";
import { matchesTerms, searchTerms } from "../../shared/search";
import { shopConditionText, type ShopData } from "../../shared/shop";

const owner = getCurrentInstance()?.proxy;
const shop = ref<ShopData>();
const failed = ref(false);
const keyword = ref("");
const shelf = ref(0);
const group = ref("");
const open = ref("");
const page = ref(1);
const pageSize = 36;
const groups = computed(() => shop.value?.groups.filter(entry => !shelf.value || entry.shelfId === shelf.value) ?? []);
const results = computed(() => {
  const terms = searchTerms(keyword.value);
  return shop.value?.products.flatMap(product => {
    if (shelf.value && shelf.value !== product.shelfId) return [];
    const offers = group.value ? product.offers.filter(offer => String(offer.groupId) === group.value) : product.offers;
    return offers.length && matchesTerms(terms, product.name, product.shelf, product.itemId,
      ...offers.map(offer => offer.groupId), ...offers.map(offer => offer.rowId))
      ? [{ ...product, offers, key: product.itemId + ':' + product.shelfId }] : [];
  }) ?? [];
});
const pages = computed(() => Math.ceil(results.value.length / pageSize));
const visible = computed(() => results.value.slice((page.value - 1) * pageSize, page.value * pageSize));
watch([keyword, shelf, group], () => { page.value = 1; open.value = ""; }, { flush: "sync" });

function selectShelf(id: number) {
  shelf.value = id;
  group.value = "";
}

function goToPage(next: number) {
  page.value = next;
  open.value = "";
  scrollToAnchor("shop-products", owner);
}

onLoad(options => {
  const { q, anchor } = pageOptions(options);
  keyword.value = q ?? "";
  loadVersionedData<ShopData>("shop").then(data => {
    shop.value = data;
    if (!anchor) return;
    const index = results.value.findIndex(product => product.rowIds.includes(Number(anchor)));
    if (index < 0) return;
    const product = results.value[index];
    page.value = Math.floor(index / pageSize) + 1;
    open.value = product.key;
    scrollToAnchor(String(product.rowIds[0]), owner);
  }, () => { failed.value = true; });
});
</script>

<template>
  <WikiShell active="/shop/" codex>
    <view class="wiki-stack">
      <view class="filter-bar wiki-stack">
        <view class="wiki-row">
          <text class="page-title wiki-title wiki-grow" role="heading" aria-level="1">格连商店图鉴</text>
          <WikiLink href="/mutual/shop/" class="wiki-link">互助商店 →</WikiLink>
        </view>
        <input v-model="keyword" class="wiki-input input-box" placeholder="搜索商品名称、编号或分组" aria-label="搜索格连商店商品" />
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
      </view>
      <text id="shop-products" class="wiki-muted" role="status">{{ failed ? "商店数据加载失败" : shop ? `共 ${results.length} 件商品` : "正在读取格连商店…" }}</text>
      <view class="grid compact-grid">
        <CatalogCard v-for="product in visible" :id="String(product.rowIds[0])" :key="product.key"
          :name="product.name" :href="product.href" :icon="product.icon" :tier="product.quality?.tier"
          :tier-label="product.quality?.label" :tags="[product.shelf]">
          <view class="compact-meta-line">参考价 {{ group ? Math.min(...product.offers.map(offer => offer.price)) : product.price }} 碎钱</view>
          <button class="wiki-button" :aria-expanded="open === product.key" @click="open = open === product.key ? '' : product.key">解锁与售卖条件</button>
          <view v-if="open === product.key" class="wiki-stack">
            <view v-for="offer in product.offers" :key="offer.rowId">
              <text class="wiki-bold">分组 {{ offer.groupId }} · {{ offer.daily ? "每日刷新" : "固定售卖" }} · {{ offer.price }} 碎钱</text>
              <view v-for="(condition, index) in offer.conditions" :key="index">{{ shopConditionText(condition) }}</view>
            </view>
          </view>
        </CatalogCard>
      </view>
      <view v-if="pages > 1" class="wiki-row pagination">
        <button class="page-btn" :disabled="page === 1" @click="goToPage(page - 1)">上一页</button>
        <text>{{ page }} / {{ pages }}</text>
        <button class="page-btn" :disabled="page === pages" @click="goToPage(page + 1)">下一页</button>
      </view>
    </view>
  </WikiShell>
</template>
