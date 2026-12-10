<script setup lang="ts">
import { computed, getCurrentInstance, ref, watch } from "vue";
import { catalogPageHref, catalogPageNumbers, catalogPageRows, catalogPageSize, type CatalogPage } from "../../../../src/lib/catalog-page";
import { itemQuality } from "../../../../src/lib/catalog-quality";
import CatalogCard from "./CatalogCard.vue";
import CatalogItemDetail from "./CatalogItemDetail.vue";
import CollectButton from "./CollectButton.vue";
import FilterPicker from "./FilterPicker.vue";
import WikiLink from "./WikiLink.vue";
import WikiShell from "./WikiShell.vue";
import WishButton from "./WishButton.vue";
import { getCraftBagQty, setCraftBagQty } from "../shared/journal";
import {
  catalogCategory, catalogEntryHref, catalogOrder, catalogQuality, catalogTags, catalogTitles, uniqueOptions,
  type CatalogDetail, type CatalogItem, type CatalogKind,
} from "../shared/catalog";
import { loadChunk, loadVersionedData } from "../shared/data";
import { isCollected, type Wish } from "../shared/journal";
import { scrollToAnchor } from "../shared/links";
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
const category = ref(options.category ?? "");
const tag = ref(options.tag ?? "");
const source = ref(options.source ?? "");
const quality = ref(options.quality ?? "");
const craft = ref(options.craft ?? "");
const collect = ref(options.collect ?? "");
const order = ref(options.order ?? "");
const orders = ["名称", "品质", "物品编号", "未收藏优先"];
const expanded = ref<number>();
const detail = ref<CatalogDetail>();
const detailError = ref(false);
let detailRequest = 0;

const categories = computed(() => uniqueOptions(items.value?.map(catalogCategory) ?? []));
const tags = computed(() => uniqueOptions(items.value?.flatMap(catalogTags) ?? []));
const sources = computed(() => uniqueOptions(items.value?.map(item => item.source) ?? []));
const qualities = computed(() => uniqueOptions(items.value?.map(catalogQuality) ?? []));
const indexById = computed(() => new Map(items.value?.map((item, index) => [item.id, index])));
const progress = computed(() => {
  const scoped = items.value?.filter(item => item.inHomepageCodex) ?? [];
  return { done: scoped.filter(item => isCollected(kind, item.id)).length, total: scoped.length };
});
const matching = computed(() => {
  const terms = searchTerms(keyword.value);
  return (items.value ?? []).filter(item =>
    matchesTerms(terms, item.name, item.en, item.id, item.setName, item.tag, item.tag2, item.source) &&
    (!category.value || catalogCategory(item) === category.value) &&
    (!tag.value || catalogTags(item).includes(tag.value)) &&
    (!source.value || item.source === source.value) &&
    (!quality.value || catalogQuality(item) === quality.value) &&
    (!craft.value || Boolean(item.craftable) === (craft.value === "可制作")) &&
    (!collect.value || isCollected(kind, item.id) === (collect.value === "已收藏")),
  ).sort((a, b) => {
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
const pageNumbers = computed(() => currentPage.value === "all" ? [1] : catalogPageNumbers(currentPage.value, pageCount.value));
const filters = { q: keyword, category, tag, source, quality, craft, collect, order };
watch(Object.values(filters), () => { if (page.value !== "all") page.value = 1; }, { flush: "sync" });

function pageHref(next: CatalogPage) {
  const query = Object.entries(filters).filter(([, ref]) => ref.value)
    .map(([key, ref]) => key + "=" + encodeURIComponent(ref.value)).join("&");
  return catalogPageHref(kind, next) + (query ? "?" + query : "");
}

function wishFor(item: CatalogItem, label: string[]): Wish {
  return {
    kind, id: String(item.id), name: item.name, sub: item.setName || item.source || "",
    href: catalogEntryHref(kind, item.id, indexById.value.get(item.id)!), icon: item.icon ?? "", tags: label,
  };
}

function cardTags(item: CatalogItem) {
  return uniqueOptions([catalogCategory(item), catalogQuality(item), ...catalogTags(item), item.craftable ? "可制作" : undefined]);
}

async function expand(item: CatalogItem) {
  const request = ++detailRequest;
  expanded.value = item.id;
  detail.value = undefined;
  detailError.value = false;
  await loadChunk<CatalogDetail[]>(kind, item.chunk).then(rows => {
    if (request === detailRequest) detail.value = rows.find(row => row.id === item.id);
  }, () => {
    if (request === detailRequest) detailError.value = true;
  });
}

function toggle(item: CatalogItem) {
  if (expanded.value === item.id) {
    expanded.value = undefined;
    detailRequest++;
  } else expand(item);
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
    for (const [key, value] of Object.entries(filters)) {
      if (key !== "order") value.value = "";
    }
    position = matching.value.findIndex(row => row.id === focus);
  }
  if (page.value !== "all") page.value = Math.floor(position / catalogPageSize) + 1;
  const request = expand(item);
  await scrollToAnchor("item-" + focus, owner);
  await request;
}

load();
</script>

<template>
  <WikiShell :active="baseHref" codex>
    <view class="wiki-stack">
      <view class="filter-bar wiki-stack">
        <view class="wiki-row">
          <text class="wiki-title wiki-grow" role="heading" aria-level="1">{{ title }}图鉴</text>
          <WikiLink class="wiki-button" :href="setsHref">{{ title }}套装</WikiLink>
        </view>
        <text v-if="items" class="wiki-muted">拾光收藏 {{ progress.done }} / {{ progress.total }}</text>
        <input v-model="keyword" class="wiki-input input-box" :placeholder="'搜索' + title + '、套装或 ID'" :aria-label="'搜索' + title" />
        <view class="wiki-row">
          <FilterPicker v-model="category" label="分类" :options="categories" />
          <FilterPicker v-model="tag" label="标签" :options="tags" />
          <FilterPicker v-model="source" label="来源" :options="sources" />
          <FilterPicker v-model="quality" label="品质" :options="qualities" />
          <FilterPicker v-if="kind === 'furniture'" v-model="craft" label="制作" :options="['可制作', '不可制作']" />
          <FilterPicker v-model="collect" label="收藏" :options="['已收藏', '未收藏']" />
          <FilterPicker v-model="order" label="排序" :options="orders" />
        </view>
      </view>
      <view v-if="failed" class="wiki-row"><text>图鉴加载失败</text><button class="wiki-button" @click="load">重试</button></view>
      <text v-else-if="!items" class="wiki-muted">正在读取图鉴…</text>
      <template v-else>
        <view class="wiki-row">
          <text class="wiki-muted wiki-grow">{{ matching.length ? `共 ${matching.length} 件` : "没有符合条件的条目" }}</text>
          <WikiLink v-if="currentPage === 'all'" class="wiki-button" :href="pageHref(1)">返回分页</WikiLink>
          <WikiLink v-else-if="pageCount > 1" class="wiki-button" :href="pageHref('all')">查看全部</WikiLink>
        </view>
        <view class="grid compact-grid catalog-grid" :class="{ 'furniture-grid': kind === 'furniture' }">
          <view v-for="item in shown" :id="'item-' + item.id" :key="item.id" class="catalog-entry"
            :class="{ 'catalog-entry-open': expanded === item.id }">
            <CatalogCard :name="item.name" :icon="item.icon" :sub="item.setName || item.en" :tags="cardTags(item)" :tier="itemQuality(item.decorQualityRank)?.tier"
              :tier-label="catalogQuality(item)"
              :href="expanded === item.id ? undefined : catalogEntryHref(kind, item.id, indexById.get(item.id)!)"
              :inline-link="true" @follow="toggle(item)">
              <template #actions>
                <CollectButton :kind="kind" :id="item.id" />
                <WishButton :wish="wishFor(item, cardTags(item))" />
              </template>
              <view class="wiki-row">
                <button class="wiki-button" :aria-expanded="expanded === item.id"
                  @click="toggle(item)">{{ expanded === item.id ? "收起详情" : "展开详情" }}</button>
                <button v-if="kind === 'furniture' && item.craftable" class="wiki-button"
                  @click="setCraftBagQty(item.id, getCraftBagQty(item.id) + 1)">
                  {{ getCraftBagQty(item.id) ? '制作清单 ×' + getCraftBagQty(item.id) : '+ 制作清单' }}
                </button>
              </view>
              <template v-if="expanded === item.id">
                <CatalogItemDetail v-if="detail" :item="detail" :set-name="item.setName"
                  :set-href="item.setId ? setsHref + item.setId + '/' : undefined" />
                <button v-else-if="detailError" class="wiki-button" @click="expand(item)">详情加载失败，重试</button>
                <text v-else class="wiki-muted">正在读取详情…</text>
              </template>
            </CatalogCard>
          </view>
        </view>
        <nav v-if="matching.length && currentPage !== 'all' && pageCount > 1"
          class="catalog-pagination pagination is-bottom" aria-label="图鉴分页">
          <text class="catalog-pagination-label">第 {{ currentPage }} / {{ pageCount }} 页</text>
          <view class="catalog-pagination-controls wiki-row">
            <WikiLink v-if="currentPage > 1" class="page-btn page-arrow" :href="pageHref(currentPage - 1)" aria-label="上一页">‹</WikiLink>
            <button v-else class="page-btn page-arrow" type="button" aria-label="上一页" disabled>‹</button>
            <template v-for="(number, index) in pageNumbers" :key="number">
              <text v-if="index && number - pageNumbers[index - 1] > 1" class="catalog-pagination-gap" aria-hidden="true">…</text>
              <WikiLink class="page-btn" :class="{ active: number === currentPage }"
                :aria-current="number === currentPage ? 'page' : undefined" :href="pageHref(number)">{{ number }}</WikiLink>
            </template>
            <WikiLink v-if="currentPage < pageCount" class="page-btn page-arrow" :href="pageHref(currentPage + 1)" aria-label="下一页">›</WikiLink>
            <button v-else class="page-btn page-arrow" type="button" aria-label="下一页" disabled>›</button>
          </view>
        </nav>
      </template>
    </view>
  </WikiShell>
</template>

<style scoped>
.catalog-grid { align-items: start; }
.catalog-entry { min-width: 0; scroll-margin-top: 12px; }
.catalog-entry-open { grid-column: 1 / -1; }
</style>
