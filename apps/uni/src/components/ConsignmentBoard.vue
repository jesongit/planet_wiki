<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, toRaw, watch } from "vue";
import type { ConsignmentItem } from "../../../../src/lib/consignment";
import { shareListingText } from "../../../../src/lib/market-share-text.ts";
import { copyShare } from "../shared/copy-share";
import { asset } from "../shared/assets";
import { loadVersionedData } from "../shared/data";
import { loadMarketFirst, useMarketBatch } from "../shared/market-render";
import { useMobileFeed } from '../shared/mobile-feed';
import { peekConsignments, peekQuotes } from "../shared/market-api";
import { consignmentGroupKey, consignmentIndex, consignmentQuotes, markConsignmentSoldOut,
  MarketApiError, type ConsignmentGroup, type ConsignmentListing } from "../shared/market-api";
import { quoteTime } from "../shared/market-time";
import { matchesTerms, searchTerms } from "../shared/search";
import MarketDialog from "./MarketDialog.vue";
import MarketListing from "./MarketListing.vue";
import SearchField from "./SearchField.vue";
import IndexPicker from "./IndexPicker.vue";
import WikiPager from "./WikiPager.vue";
import { identityKey } from "../../../../functions/_lib/merge";
// #ifdef H5
import { removeConsignment } from "../shared/market-api";
// #endif
import type { OwnedConsignment } from "../shared/market-api";
import ConsignmentPublish from "./ConsignmentPublish.vue";

defineOptions({ options: { styleIsolation: "apply-shared" } });
import WikiButton from "./WikiButton.vue";
import WikiImage from "./WikiImage.vue";

const items = ref<readonly ConsignmentItem[]>([]);
const groups = ref<ConsignmentGroup[]>([]);
const offers = ref<Record<string, { listings: ConsignmentListing[]; nextCursor: string | null }>>({});
const period = ref("");
const resetAt = ref("");
const now = ref(Date.now());
let clock: ReturnType<typeof setInterval>;
const error = ref("");
const busy = ref(false);
const keyword = ref("");
const draft = ref("");
const category = ref("作物果实");
const refreshCount = ref(0);
const page = ref(1);
const size = 12;
const editor = ref(false);
const showFilters = ref(false);
let canManage = false;
// #ifdef H5
canManage = true;
showFilters.value = !matchMedia("(max-width: 760px)").matches;
// #endif
function consignmentRangeText(min: number, max: number) {
  return min === max ? min.toLocaleString('zh-CN') : min.toLocaleString('zh-CN') + '–' + max.toLocaleString('zh-CN');
}
const confirming = ref("");
const index = computed(() => new Map(items.value.map(row => [row.id, row])));
const categories = computed(() => [...new Set(items.value.map(row => row.category))]);
const listingTerms = computed(() => searchTerms(keyword.value));
const results = computed(() => {
  const terms = listingTerms.value;
  return groups.value.flatMap(group => {
    const row = index.value.get(group.itemId);
    return row && (terms.length || !category.value || row.category === category.value) && matchesTerms(terms, row.name)
      ? [{ ...group, row, key: consignmentGroupKey(group) }] : [];
  });
});
const mobile = useMobileFeed(() => {
  if (!busy.value && page.value * size < results.value.length && visible.value.every(row => offers.value[row.key])) page.value++;
});
watch(mobile, () => { page.value = 1; });
const visible = computed(() => results.value.slice(mobile.value ? 0 : (page.value - 1) * size, page.value * size));

function selectCategory(value: string) {
  category.value = value;
  draft.value = "";
  submitSearch("");
}

function submitSearch(query: string) {
  keyword.value = query;
  page.value = 1;
}

const rendered = useMarketBatch(visible, [() => mobile.value ? 1 : page.value, category, keyword, period]);
let expiredThrough = "";
let expires = 0;
let freshQuotes = false;
let reloadPending = false;
let disposed = false;
let expiryTimer: ReturnType<typeof setTimeout>;

function expire() {
  expiredThrough = period.value || expiredThrough;
  period.value = "";
  groups.value = [];
  offers.value = {};
  personalOpen.value = false;
  clearTimeout(expiryTimer);
}

function reload() {
  if (busy.value) reloadPending = true;
  else void run(load);
}

async function load(fresh = true): Promise<void> {
  const directory = items.value.length ? undefined : loadVersionedData<{ items: ConsignmentItem[] }>("consignmentCatalog");
  let shown: ConsignmentGroup[] | undefined;
  await loadMarketFirst(directory, consignmentIndex(fresh), (catalog, data) => {
    if (disposed || shown === data.groups) return;
    if (catalog) items.value = catalog.items;
    showIndex(data, fresh);
    shown = data.groups;
  }, fresh ? undefined : peekConsignments);
}

function showIndex(data: Awaited<ReturnType<typeof consignmentIndex>>, fresh: boolean) {
  const lifetime = Date.parse(data.resetAt) - Date.parse(data.now);
  if (!(lifetime > 0) || data.period <= expiredThrough || data.period < period.value) {
    if (!fresh) { reloadPending = true; return; }
    throw new Error("寄售架已刷新，请重新载入后再操作");
  }
  if (period.value && data.period !== period.value) personalOpen.value = false;
  clearTimeout(expiryTimer);
  expires = Date.now() + lifetime;
  expiryTimer = setTimeout(() => { expire(); reload(); }, lifetime);
  freshQuotes = fresh;
  period.value = data.period;
  resetAt.value = data.resetAt;
  const initial: typeof offers.value = {};
  for (const { key, listings, nextCursor } of data.preview ?? []) {
    if (listings.every(row => row.period === data.period)) initial[key] = { listings, nextCursor };
  }
  offers.value = initial;
  groups.value = data.groups;
  refreshCount.value++;
  page.value = Math.min(page.value, Math.ceil(results.value.length / size) || 1);
}

async function run(action: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    await action();
  } catch (cause) {
    if (cause instanceof MarketApiError && cause.code === "PERIOD_CHANGED") {
      expire();
      await load().catch(() => {});
    }
    error.value = cause instanceof Error ? cause.message : "寄售请求失败";
  } finally {
    busy.value = false;
    if (reloadPending && !disposed) { reloadPending = false; reload(); }
  }
}

async function quotes(keys: string[], cursor?: string | null) {
  const forPeriod = period.value;
  const target = offers.value;
  if (!cursor && !freshQuotes) {
    for (const { key, listings, nextCursor } of peekQuotes(keys, forPeriod)?.groups ?? []) {
      target[key] = { listings, nextCursor };
    }
  }
  const initial = new Map(keys.map(key => [key, target[key]]));
  const data = await consignmentQuotes(keys, forPeriod, cursor, freshQuotes);
  // 同一期手动刷新也会替换报价表，迟到的旧请求不能覆盖新表或已追加的报价。
  if (target !== offers.value || forPeriod !== period.value) return;
  for (const { key, listings, nextCursor } of data.groups) {
    if (target[key] !== initial.get(key) || toRaw(target[key]?.listings) === listings) continue;
    target[key] = { listings: cursor ? [...target[key].listings, ...listings] : listings, nextCursor };
  }
}

watch([() => visible.value.map(row => row.key).join(","), refreshCount], async ([key, generation]) => {
  const missing = key ? key.split(",").filter(entry => !offers.value[entry]) : [];
  if (!missing.length) return;
  try {
    // 刷新长列表时仍按页请求，避免超过接口每次 20 组的限制。
    for (let i = 0; i < missing.length; i += size) {
      if (disposed || generation !== refreshCount.value || !period.value) return;
      await quotes(missing.slice(i, i + size));
    }
  }
  catch (cause) {
    if (disposed || generation !== refreshCount.value || !period.value) return;
    if (cause instanceof MarketApiError && cause.code === "PERIOD_CHANGED") {
      expire(); reload(); return;
    }
    if (visible.value.some(row => missing.includes(row.key) && !offers.value[row.key])) {
      error.value = cause instanceof Error ? cause.message : "寄售报价请求失败";
    }
  }
});
onMounted(() => {
  clock = setInterval(() => { now.value = Date.now(); }, 60_000);
  void run(() => load(false));
});
onUnmounted(() => { disposed = true; clearInterval(clock); clearTimeout(expiryTimer); });

async function soldOut(listing: ConsignmentListing) {
  // #ifdef H5
  if (confirming.value !== listing.id) {
    confirming.value = listing.id;
    return;
  }
  confirming.value = "";
  // #endif
  // #ifndef H5
  const { confirm } = await uni.showModal({ title: "标记售罄", content: "确认这条寄售已售罄？" });
  if (!confirm || listing.period !== period.value || Date.now() >= expires) return;
  // #endif
  await run(async () => {
    await markConsignmentSoldOut(listing.id, listing.period);
    await load();
  });
}

const ownedKey = "planet:market:consignments:owned";
const personalOpen = ref(false);
const owned = ref<ConsignmentListing[]>([]);
const ownerKey = ref("");
const editing = ref<OwnedConsignment>();
const removing = ref("");
let ownedStored = true;
const owners = computed(() => new Map(owned.value.map(row => [identityKey(row.profile), row.profile])));
const headings = ['物品', '特质', '星级', '尺寸', '价格', '发布时间', ...(canManage ? ['互动'] : [])];
const ownerIds = computed(() => [...owners.value.keys()]);
const accounts = computed(() => [...owners.value.values()].map(owner => [owner.nick, owner.starCode, owner.uid].filter(Boolean).join(' · ')));
const personalListings = computed(() => owned.value.filter(row => identityKey(row.profile) === ownerKey.value)
  .sort((a, b) => b.updatedAt - a.updatedAt));

function readOwned() {
  if (!ownedStored) return owned.value.filter(row => row.period === period.value);
  try {
    let stored: ConsignmentListing[];
    // #ifdef H5
    stored = JSON.parse(localStorage.getItem(ownedKey) ?? "[]");
    // #endif
    // #ifndef H5
    stored = uni.getStorageSync(ownedKey) || [];
    // #endif
    return stored.filter(row => row.period === period.value && (!canManage || isOwned(row)) && index.value.has(row.entry.itemId));
  } catch {
    return owned.value.filter(row => row.period === period.value);
  }
}

function showMine() {
  owned.value = readOwned();
  ownerKey.value = owners.value.has(ownerKey.value) ? ownerKey.value : owners.value.keys().next().value ?? "";
  error.value = removing.value = "";
  personalOpen.value = true;
}

function saveOwned(listings: ConsignmentListing[], removed?: string) {
  const replaced = new Set(listings.map(row => row.id));
  owned.value = [...listings, ...readOwned().filter(row => row.id !== removed && !replaced.has(row.id))];
  try {
    // #ifdef H5
    localStorage.setItem(ownedKey, JSON.stringify(owned.value));
    // #endif
    // #ifndef H5
    uni.setStorageSync(ownedKey, owned.value);
    // #endif
    ownedStored = true;
  } catch {
    ownedStored = false;
    uni.showToast({ title: "本地存储不可用，本次寄售仅保留至关闭页面", icon: "none" });
  }
}

function closeEditor() {
  editor.value = false;
  if (editing.value) {
    editing.value = undefined;
    showMine();
  }
}

function isOwned(listing: ConsignmentListing): listing is OwnedConsignment {
  return canManage && 'editToken' in listing && typeof listing.editToken === 'string' && !!listing.editToken;
}
function editable(listing: ConsignmentListing) {
  const row = index.value.get(listing.entry.itemId);
  return row && row.category !== '创想卡' && row.category !== '新春福袋用' && isOwned(listing);
}
function editListing(listing: ConsignmentListing) {
  if (!isOwned(listing)) return;
  personalOpen.value = false;
  editing.value = listing;
  editor.value = true;
}

function removeListing(listing: ConsignmentListing) {
  // #ifdef H5
  if (!isOwned(listing)) return;
  if (removing.value !== listing.id) {
    removing.value = listing.id;
    return;
  }
  removing.value = "";
  return run(async () => {
    await removeConsignment(listing);
    saveOwned([], listing.id);
    if (!owners.value.has(ownerKey.value)) ownerKey.value = owners.value.keys().next().value ?? "";
    await load();
  });
  // #endif
}

function completePublish(listings: OwnedConsignment[]) {
  let records: ConsignmentListing[];
  // #ifndef H5
  // 微信仅保留本机展示所需的字段。
  records = listings.map(({ editToken, ...record }) => record);
  // #endif
  // #ifdef H5
  records = listings;
  // #endif
  saveOwned(records);
  closeEditor();
  reload();
}

function moreQuotes(key: string) {
  const cursor = offers.value[key]?.nextCursor;
  if (cursor) void run(() => quotes([key], cursor));
}

function shareGroup(key: string, name: string) {
  const rows = offers.value[key]?.listings;
  if (!rows?.length) return;
  return copyShare(shareListingText("consignments", name, rows));
}
</script>

<template>
  <view class="wiki-stack" data-market-page="consignments">
    <view class="detail-sheet consignment-hero">
      <view class="section-head">
        <view class="section-title-group">
          <WikiImage mode="aspectFit" class="official-star-bullet" :src="asset('official/star-brown.png')" alt="" /><text class="section-title">物品寄售</text>
          <view class="portal-count-pill">{{ period ? groups.length + ' 项' : error ? '加载失败' : '加载中…' }}</view>
        </view>
        <view class="detail-text"><view class="tag tag-blue">寄售每日 06:00 刷新</view></view>
        <view class="consignment-actions">
          <WikiButton class="btn-storybook" type="button" :disabled="busy || !items.length" aria-haspopup="dialog" @click="showMine">我的寄售</WikiButton>
          <WikiButton class="btn-storybook btn-storybook-yellow" type="button" :disabled="busy || !period"
            aria-haspopup="dialog" @click="editor = true">发布寄售</WikiButton>
        </view>
      </view>
      <view v-if="error" role="alert" class="detail-text">{{ error }}</view>
    </view>
    <ConsignmentPublish v-if="editor" :items="items" :period="period" :editing="editing" @close="closeEditor" @refresh="run(load)"
      @published="completePublish" />
    <MarketDialog v-if="personalOpen" panel="market-consignment-personal" title="我的寄售" :hint="canManage ? '在此浏览器发布的寄售，可修改或下架。' : '本机今日发布的寄售，每天 06:00 刷新。'"
      :busy="busy" @close="personalOpen = false">
      <IndexPicker v-if="accounts.length" :options="accounts" :model-value="ownerIds.indexOf(ownerKey)" label="选择发布账号" @update:model-value="ownerKey = ownerIds[$event]" />
      <view v-if="personalListings.length" class="consignment-personal-scroll" role="region" tabindex="0" aria-label="滚动查看寄售记录">
        <view class="consignment-personal-table" :class="{ manageable: canManage }" role="table" aria-label="我的寄售列表">
          <view class="personal-table-row" role="row"><text v-for="label in headings" :key="label" role="columnheader">{{ label }}</text></view>
          <view v-for="listing in personalListings" :key="listing.id" class="personal-table-row" role="row">
            <text role="rowheader">{{ index.get(listing.entry.itemId)?.name }}</text>
            <text role="cell">{{ [listing.entry.sizeTag?.toUpperCase(), listing.entry.shiny && '焕彩'].filter(Boolean).join(' · ') || '—' }}</text>
            <text role="cell">{{ listing.entry.stars ?? '—' }}</text>
            <text role="cell">{{ listing.entry.size ?? '—' }}</text>
            <text role="cell">{{ consignmentRangeText(listing.entry.priceMin, listing.entry.priceMax) }}</text>
            <text role="cell">{{ quoteTime(listing.createdAt ?? listing.updatedAt, now) }}</text>
            <view v-if="canManage" class="consignment-personal-actions" role="cell">
              <WikiButton v-if="editable(listing)" type="button" class="btn btn-secondary btn-sm"
                :disabled="busy" @click="editListing(listing)">修改</WikiButton>
              <WikiButton type="button" class="btn btn-ghost btn-sm" :disabled="busy"
                @click="removeListing(listing)">{{ removing === listing.id ? '确认下架' : '下架' }}</WikiButton>
            </view>
          </view>
        </view>
      </view>
      <view v-else class="detail-text">你今天还没有发布寄售。</view>
      <view class="market-status" role="status">{{ error }}</view>
    </MarketDialog>
    <view class="toolbar filter-panel market-filters consignment-filters">
      <view class="filter-search-row">
        <SearchField v-model="draft" class="filter-search-box" label="搜索寄售物品名称或拼音首字母"
          placeholder="搜索物品名或拼音首字母…" clearable :active="Boolean(keyword)" @submit="submitSearch" />
        <view class="filter-quick-tools"><WikiButton type="button" class="filter-collapse-btn" :aria-expanded="showFilters" @click="showFilters = !showFilters">{{ showFilters ? '收起筛选 ▴' : '展开筛选 ▾' }}</WikiButton></view>
      </view>
      <view v-show="showFilters" class="filter-collapsible" data-ready>
        <view class="filter-panel-rows"><view class="filter-group-row"><view class="filter-group-label">分类</view>
          <view class="filter-group-pills" role="group" aria-label="按寄售分类筛选">
            <WikiButton v-for="option in ['', ...categories]" :key="option" type="button" class="filter-pill"
              :class="{ active: !listingTerms.length && category === option }"
              :aria-pressed="!listingTerms.length && category === option" @click="selectCategory(option)">{{ option || '全部' }}</WikiButton>
          </view>
        </view></view>
      </view>
    </view>
    <view v-if="!results.length && !error" class="detail-sheet detail-text consignment-empty" role="status">{{ busy || !period ? '正在读取寄售…' : groups.length ? '当前分类没有符合条件的寄售。' : '今天还没有谷民分享寄售。' }}</view>
    <view class="grid compact-grid market-listings" data-list>
      <MarketListing v-for="group in rendered" :key="group.key" kind="consignments" :name="group.row.name" :icon="group.row.icon"
        :quality-rank="group.row.qualityRank" :creature="group.row.kind === 'creature'"
        :can-share="!!offers[group.key]?.listings.length" @share="shareGroup(group.key, group.row.name)"
        :listings="offers[group.key]?.listings" :now="now" :count="group.count" :size-tag="group.sizeTag" :shiny="group.shiny"
        :auto-more="mobile" :has-more="!!offers[group.key]?.nextCursor" :busy="busy" :confirming="confirming" @cancel-confirm="confirming = ''" @sold-out="soldOut" @more="moreQuotes(group.key)" />
    </view>
    <WikiPager v-if="!mobile" :page="page" :pages="Math.ceil(results.length / size)" @change="page = $event" />
  </view>
</template>

<style scoped>

.consignment-personal-scroll { max-height: 50vh; overflow: auto; }
.consignment-personal-table { min-width: 370px; }
.personal-table-row { display: grid; grid-template-columns: minmax(80px, 1.5fr) repeat(4, minmax(0, 1fr)) 72px; gap: 5px; align-items: center; border-bottom: 1px solid var(--line-soft); font-size: 13px; padding: 5px; }
.personal-table-row:first-child { font-weight: bold; }
.manageable { min-width: 530px; }
.manageable .personal-table-row { grid-template-columns: minmax(80px, 1.5fr) repeat(4, minmax(0, 1fr)) 72px 8.5rem; }
.consignment-personal-actions { display: flex; gap: 4px; }
.consignment-hero { padding: 6px clamp(10px, 2vw, 18px); margin-bottom: 0; }
.consignment-hero .section-head { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 3px 12px; align-items: center; margin: 0; }
.consignment-hero .section-title-group { gap: 3px 7px; }
.consignment-hero .detail-text { margin: 0; }
.consignment-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
.consignment-actions .btn-storybook { height: 32px; padding-inline: 10px; }
.consignment-filters, .consignment-empty { margin: 0; }
.consignment-empty { padding: 20px; text-align: center; }
@media (max-width: 520px) {
  .consignment-hero .section-head { grid-template-columns: minmax(0, 1fr); }
  .consignment-filters .filter-search-row { flex-wrap: wrap; }
}
</style>
