<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from "vue";
import type { ConsignmentItem, ConsignmentStars } from "../../../../src/lib/consignment";
import { normalizeProfile } from "../../../../functions/_lib/validate";
import { shareListingText } from "../../../../src/lib/market-share-text.ts";
import { copyShare } from "../shared/copy-share";
import { asset } from "../shared/assets";
import { loadVersionedData } from "../shared/data";
import { consignmentGroupKey, consignmentIndex, consignmentQuotes, markConsignmentSoldOut, publishConsignments,
  MarketApiError, type ConsignmentGroup, type ConsignmentListing } from "../shared/market-api";
import { readMarketProfile, saveMarketProfile } from "../shared/market-profile";
// #ifndef H5
import { copyCode } from "../shared/market-profile";
// #endif
import { quoteTime } from "../shared/market-time";
import { matchesTerms, searchTerms } from "../shared/search";
import CatalogCard from "./CatalogCard.vue";
import FilterPicker from "./FilterPicker.vue";
import SearchField from "./SearchField.vue";
import IndexPicker from "./IndexPicker.vue";
import WikiPager from "./WikiPager.vue";
// #ifdef H5
import { consignmentRangeText } from "../../../../src/scripts/consignment-editor";
import { canPublishConsignment } from "../../../../src/lib/consignment";
import { identityKey } from "../../../../functions/_lib/merge";
import { removeConsignment, type OwnedConsignment } from "../shared/market-api";
import ConsignmentPublish from "./ConsignmentPublish.vue";
import MarketDialog from "./MarketDialog.vue";
import MarketIdentity from "./MarketIdentity.vue";
import MarketListing from "./MarketListing.vue";
import { NativeButton } from "./NativeControls";
// #endif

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
// #ifdef H5
const showFilters = ref(!matchMedia("(max-width: 760px)").matches);
// #endif
const itemQuery = ref("");
const item = ref<ConsignmentItem>();
const confirming = ref("");
const profile = reactive(readMarketProfile());
const form = reactive({ quantityMin: "1", quantityMax: "", priceMin: "", priceMax: "",
  stars: null as ConsignmentStars | null, size: "", shiny: false });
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
const visible = computed(() => results.value.slice((page.value - 1) * size, page.value * size));
const choices = computed(() => {
  const terms = searchTerms(itemQuery.value);
  return items.value.filter(row => row.category !== "创想卡" && row.category !== "新春福袋用" &&
    matchesTerms(terms, row.name)).slice(0, 50);
});

function selectCategory(value: string) {
  category.value = value;
  draft.value = "";
  submitSearch("");
}

function submitSearch(query: string) {
  keyword.value = query;
  page.value = 1;
}

async function load() {
  const data = await consignmentIndex();
  period.value = data.period;
  resetAt.value = data.resetAt;
  offers.value = {};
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
      await load().catch(() => {});
    }
    error.value = cause instanceof Error ? cause.message : "寄售请求失败";
  } finally {
    busy.value = false;
  }
}

async function quotes(keys: string[], cursor?: string | null) {
  const forPeriod = period.value;
  const data = await consignmentQuotes(keys, forPeriod, cursor);
  if (forPeriod !== period.value) return;
  for (const { key, listings, nextCursor } of data.groups) {
    offers.value[key] = { listings: cursor ? [...offers.value[key].listings, ...listings] : listings, nextCursor };
  }
}

watch([() => visible.value.map(row => row.key).join(","), refreshCount], async ([key]) => {
  const missing = key ? key.split(",").filter(entry => !offers.value[entry]) : [];
  if (missing.length) {
    await quotes(missing).catch(cause => { error.value = cause.message; });
  }
});
onMounted(() => {
  clock = setInterval(() => { now.value = Date.now(); }, 60_000);
  void run(async () => {
    const [catalog] = await Promise.all([loadVersionedData<{ items: ConsignmentItem[] }>("consignmentCatalog"), load()]);
    items.value = catalog.items;
  });
});
onUnmounted(() => clearInterval(clock));

function select(row: ConsignmentItem) {
  item.value = row;
  Object.assign(form, { stars: row.stars[0] ?? null, size: "", shiny: false });
}

function publish() {
  return run(async () => {
    const valid = normalizeProfile(profile);
    if (!valid.ok) throw new Error(valid.error.message);
    if (!item.value) throw new Error("请选择寄售物品");
    await publishConsignments({ period: period.value, profile: valid.value, entries: [{
      itemId: item.value.id, quantityMin: Number(form.quantityMin), quantityMax: Number(form.quantityMax || form.quantityMin),
      priceMin: Number(form.priceMin), priceMax: Number(form.priceMax || form.priceMin), stars: form.stars,
      size: form.size ? Number(form.size) : null, shiny: form.shiny,
    }] });
    saveMarketProfile(valid.value);
    editor.value = false;
    item.value = undefined;
    await load();
  });
}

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
  if (!confirm) return;
  // #endif
  await run(async () => {
    await markConsignmentSoldOut(listing.id, listing.period);
    await load();
  });
}

// #ifdef H5
const ownedKey = "planet:market:consignments:owned";
const personalOpen = ref(false);
const owned = ref<OwnedConsignment[]>([]);
const ownerKey = ref("");
const editing = ref<OwnedConsignment>();
const removing = ref("");
let ownedStored = true;
const owners = computed(() => new Map(owned.value.map(row => [identityKey(row.profile), row.profile])));
const personalListings = computed(() => owned.value.filter(row => identityKey(row.profile) === ownerKey.value)
  .sort((a, b) => b.updatedAt - a.updatedAt));

function readOwned() {
  if (!ownedStored) return owned.value.filter(row => row.period === period.value);
  try {
    const stored: OwnedConsignment[] = JSON.parse(localStorage.getItem(ownedKey) ?? "[]");
    return stored.filter(row => row.period === period.value && row.editToken && index.value.has(row.entry.itemId));
  } catch {
    return owned.value;
  }
}

function showMine() {
  owned.value = readOwned();
  ownerKey.value = owners.value.has(ownerKey.value) ? ownerKey.value : owners.value.keys().next().value ?? "";
  error.value = removing.value = "";
  personalOpen.value = true;
}

function saveOwned(listings: OwnedConsignment[], removed?: string) {
  const replaced = new Set(listings.map(row => row.id));
  owned.value = [...listings, ...readOwned().filter(row => row.id !== removed && !replaced.has(row.id))];
  try {
    localStorage.setItem(ownedKey, JSON.stringify(owned.value));
    ownedStored = true;
  } catch {
    ownedStored = false;
    error.value = "本地存储不可用，请在关闭页面前管理本次寄售";
  }
}

function closeEditor() {
  editor.value = false;
  if (editing.value) {
    editing.value = undefined;
    showMine();
  }
}

function editListing(listing: OwnedConsignment) {
  personalOpen.value = false;
  editing.value = listing;
  editor.value = true;
}

function removeListing(listing: OwnedConsignment) {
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
}

function completePublish(listings: OwnedConsignment[]) {
  saveOwned(listings);
  closeEditor();
  void run(load);
}
// #endif

function shareGroup(key: string, name: string) {
  const rows = offers.value[key]?.listings;
  if (!rows?.length) return;
  return copyShare(shareListingText("consignments", name, rows));
}
</script>

<template>
  <view class="wiki-stack" data-market-page="consignments">
    <!-- #ifdef H5 -->
    <header class="detail-sheet consignment-hero">
      <div class="section-head">
        <div class="section-title-group">
          <img class="official-star-bullet" :src="asset('official/star-brown.png')" alt="" /><h2 class="section-title">物品寄售</h2>
          <span class="portal-count-pill">{{ period ? groups.length + ' 项' : '加载中…' }}</span>
        </div>
        <p class="detail-text"><span class="tag tag-blue">寄售每日 06:00 刷新</span></p>
        <div class="consignment-actions">
          <button class="btn-storybook" type="button" :disabled="busy" @click="run(load)">刷新</button>
          <NativeButton class="btn-storybook" type="button" :disabled="busy || !items.length" aria-haspopup="dialog" @click="showMine">我的寄售</NativeButton>
          <button class="btn-storybook btn-storybook-yellow" type="button" :disabled="busy || !period"
            aria-haspopup="dialog" @click="editor = true">发布寄售</button>
        </div>
      </div>
      <p v-if="error" role="alert" class="detail-text">{{ error }}</p>
    </header>
    <!-- #endif -->
    <!-- #ifndef H5 -->
    <view class="detail-sheet wiki-stack">
      <text class="wiki-heading">物品寄售</text>
      <text v-if="resetAt" class="wiki-muted">寄售每日 06:00 刷新</text>
      <view class="wiki-row">
        <button class="wiki-button" :disabled="busy || !period" @click="editor = !editor">{{ editor ? '关闭发布表单' : '发布寄售' }}</button>
        <button class="wiki-button" :disabled="busy" @click="run(load)">刷新</button>
      </view>
      <text v-if="error" role="alert">{{ error }}</text>
    </view>
    <!-- #endif -->
    <!-- #ifdef H5 -->
    <ConsignmentPublish v-if="editor" :items="items" :period="period" :editing="editing" @close="closeEditor" @refresh="run(load)"
      @published="completePublish" />
    <MarketDialog v-if="personalOpen" panel="market-consignment-personal" title="我的寄售" hint="在此浏览器发布的寄售，可修改或下架。"
      @close="personalOpen = false">
      <select v-if="owners.size > 1" v-model="ownerKey" class="market-input" aria-label="选择发布账号">
        <option v-for="[key, owner] in owners" :key="key" :value="key">{{ [owner.nick, owner.starCode, owner.uid].filter(Boolean).join(' · ') }}</option>
      </select>
      <div v-if="personalListings.length" class="consignment-personal-scroll" role="region" tabindex="0" aria-label="滚动查看寄售记录">
        <table class="backup-compare-table consignment-personal-table" aria-label="我的寄售列表">
          <thead><tr><th v-for="label in ['物品', '特质', '星级', '尺寸', '数量', '价格', '互动']" :key="label" scope="col">{{ label }}</th></tr></thead>
          <tbody><tr v-for="listing in personalListings" :key="listing.id">
            <th scope="row">{{ index.get(listing.entry.itemId)?.name }}</th>
            <td>{{ [listing.entry.sizeTag?.toUpperCase(), listing.entry.shiny && '焕彩'].filter(Boolean).join(' · ') || '—' }}</td>
            <td>{{ listing.entry.stars ?? '—' }}</td>
            <td>{{ listing.entry.size ?? '—' }}</td>
            <td>{{ consignmentRangeText(listing.entry.quantityMin, listing.entry.quantityMax) }}</td>
            <td>{{ consignmentRangeText(listing.entry.priceMin, listing.entry.priceMax) }}</td>
            <td class="consignment-personal-actions">
              <NativeButton v-if="canPublishConsignment(index.get(listing.entry.itemId)!)" type="button" class="btn btn-secondary btn-sm"
                :disabled="busy" @click="editListing(listing)">修改</NativeButton>
              <NativeButton type="button" class="btn btn-ghost btn-sm" :disabled="busy"
                @click="removeListing(listing)">{{ removing === listing.id ? '确认下架' : '下架' }}</NativeButton>
            </td>
          </tr></tbody>
        </table>
      </div>
      <p v-else class="detail-text">你今天还没有发布寄售。</p>
      <p class="market-status" role="status">{{ error }}</p>
    </MarketDialog>
    <!-- #endif -->
    <!-- #ifndef H5 -->
    <view v-if="editor" class="detail-sheet wiki-stack">
      <view class="wiki-row">
        <input v-model="profile.nick" class="wiki-input" placeholder="昵称（选填）" />
        <input v-model="profile.starCode" class="wiki-input" placeholder="星空码" />
        <input v-model="profile.uid" class="wiki-input" type="number" placeholder="UID" />
      </view>
      <input v-model="itemQuery" class="wiki-input" placeholder="搜索物品名或拼音首字母…" />
      <IndexPicker :options="choices.map(row => row.name + ' #' + row.id)" :model-value="choices.findIndex(row => row.id === item?.id)"
        label="选择寄售物品" :placeholder="choices.length ? '选择寄售物品' : '未找到物品'" @update:model-value="select(choices[$event])" />
      <template v-if="item">
        <text class="wiki-muted">参考价 {{ item.basePrice }} · 数量上限 {{ item.quantityMax }}</text>
        <view class="wiki-row">
          <input v-model="form.quantityMin" class="wiki-input" type="number" placeholder="最少数量" />
          <input v-model="form.quantityMax" class="wiki-input" type="number" placeholder="最多数量（选填）" />
          <input v-model="form.priceMin" class="wiki-input" type="number" placeholder="最低单价" />
          <input v-model="form.priceMax" class="wiki-input" type="number" placeholder="最高单价（选填）" />
        </view>
        <view class="wiki-row">
          <IndexPicker v-if="item.stars.length" :options="item.stars.map(star => star + ' 星')" :model-value="item.stars.indexOf(form.stars!)"
            label="星级" @update:model-value="form.stars = item!.stars[$event]" />
          <input v-if="item.size" v-model="form.size" class="wiki-input" type="digit" :placeholder="item.size.min + '–' + item.size.max + ' ' + item.size.unit + '（选填）'" />
          <button v-if="item.shiny" class="wiki-button" :class="{ 'wiki-button-active': form.shiny }" @click="form.shiny = !form.shiny">异色</button>
        </view>
        <button class="wiki-button wiki-button-active" :disabled="busy" @click="publish">确认发布</button>
      </template>
    </view>
    <!-- #endif -->
    <!-- #ifdef H5 -->
    <div class="toolbar filter-panel market-filters consignment-filters">
      <div class="filter-search-row">
        <SearchField v-model="draft" class="filter-search-box" label="搜索寄售物品名称或拼音首字母"
          placeholder="搜索物品名或拼音首字母…" clearable :active="Boolean(keyword)" @submit="submitSearch" />
        <div class="filter-quick-tools"><button type="button" class="filter-collapse-btn" :aria-expanded="showFilters" @click="showFilters = !showFilters">{{ showFilters ? '收起筛选 ▴' : '展开筛选 ▾' }}</button></div>
      </div>
      <div v-show="showFilters" class="filter-collapsible" data-ready>
        <div class="filter-panel-rows"><div class="filter-group-row"><span class="filter-group-label">分类</span>
          <div class="filter-group-pills" role="group" aria-label="按寄售分类筛选">
            <button v-for="option in ['', ...categories]" :key="option" type="button" class="filter-pill"
              :class="{ active: !listingTerms.length && category === option }"
              :aria-pressed="!listingTerms.length && category === option" @click="selectCategory(option)">{{ option || '全部' }}</button>
          </div>
        </div></div>
      </div>
    </div>
    <p v-if="!results.length" class="detail-sheet detail-text consignment-empty" role="status">{{ busy ? '正在读取寄售…' : groups.length ? '当前分类没有符合条件的寄售。' : '今天还没有谷民分享寄售。' }}</p>
    <!-- #endif -->
    <!-- #ifndef H5 -->
    <view class="filter-bar wiki-row">
      <SearchField v-model="draft" input-class="wiki-input" label="搜索寄售物品名称或拼音首字母"
        placeholder="搜索物品名或拼音首字母…" clearable :active="Boolean(keyword)" @submit="submitSearch" />
      <FilterPicker :model-value="listingTerms.length ? '' : category" label="分类" :options="categories" @update:model-value="selectCategory" />
    </view>
    <text v-if="!results.length" class="wiki-muted">{{ busy ? '正在读取寄售…' : '当前没有匹配的寄售' }}</text>
    <!-- #endif -->
    <!-- #ifdef H5 -->
    <div class="grid compact-grid market-listings" data-list>
      <MarketListing v-for="group in visible" :key="group.key" kind="consignments" :name="group.row.name" :icon="group.row.icon"
        :quality-rank="group.row.qualityRank" :creature="group.row.kind === 'creature'"
        :can-share="!!offers[group.key]?.listings.length" @share="shareGroup(group.key, group.row.name)">
        <template #title>
          <span v-if="group.sizeTag || group.shiny" class="market-consignment-variant-tags">
            <span v-if="group.sizeTag" class="tag tag-xs market-consignment-variant-tag tag-gold">{{ group.sizeTag.toUpperCase() }}</span>
            <span v-if="group.shiny" class="tag tag-xs market-consignment-variant-tag is-prismatic">焕彩</span>
          </span>
          <span class="market-consignment-card-count">共 {{ group.count }} 条</span>
        </template>
        <li v-for="listing in offers[group.key]?.listings" :key="listing.id" class="market-list-row">
          <template v-if="group.row.kind === 'creature'">
            <span class="market-consignment-measure market-cell-stars">{{ listing.entry.stars ? listing.entry.stars + ' 星' : '—' }}</span>
            <span class="market-consignment-measure market-cell-size">{{ listing.entry.size ?? '—' }}</span>
          </template>
          <span class="market-cell-quantity">{{ consignmentRangeText(listing.entry.quantityMin, listing.entry.quantityMax) }}</span>
          <span class="market-price market-cell-price"><span class="market-price-frag"><img class="market-price-icon" :src="asset('standalone/58952.png')" alt="" />
            {{ consignmentRangeText(listing.entry.priceMin, listing.entry.priceMax) }}
          </span></span>
          <MarketIdentity :profile="listing.profile" show-missing-nick />
          <time class="market-list-time" :datetime="new Date(listing.updatedAt).toISOString()">{{ quoteTime(listing.updatedAt, now) }}</time>
          <NativeButton type="button" class="tag tag-xs tag-red market-copy market-identity market-listing-confirm market-cell-action"
            :data-listing-confirming="confirming === listing.id ? '' : undefined" :disabled="busy"
            :aria-label="(confirming === listing.id ? '确认售罄：' : '标记售罄：') + group.row.name"
            @blur="confirming === listing.id && (confirming = '')" @click="soldOut(listing)">{{ confirming === listing.id ? '确认' : '售罄' }}</NativeButton>
        </li>
        <li v-if="offers[group.key] && !offers[group.key].listings.length" class="market-list-row"><span class="market-list-empty">暂无有效报价</span></li>
        <template #more>
          <NativeButton v-if="offers[group.key]?.nextCursor" type="button" class="btn-storybook market-consignment-more" data-consignment-more
            :disabled="busy" @click="run(() => quotes([group.key], offers[group.key].nextCursor))">加载更多报价</NativeButton>
        </template>
      </MarketListing>
    </div>
    <!-- #endif -->
    <!-- #ifndef H5 -->
    <view class="grid compact-grid">
      <CatalogCard v-for="group in visible" :key="group.key" :name="group.row.name" :icon="group.row.icon ?? undefined"
        :tags="[group.row.category, group.sizeTag === 'min' ? '最小' : group.sizeTag === 'max' ? '最大' : '', group.shiny ? '异色' : ''].filter(Boolean)">
        <text class="wiki-muted">{{ group.count }} 条报价</text>
        <button class="wiki-button" :disabled="!offers[group.key]?.listings.length" @click="shareGroup(group.key, group.row.name)">分享</button>
        <view v-for="listing in offers[group.key]?.listings" :key="listing.id" class="wiki-spec wiki-stack">
          <text>{{ listing.entry.priceMin }}{{ listing.entry.priceMax !== listing.entry.priceMin ? '–' + listing.entry.priceMax : '' }} 碎钱 ·
            {{ listing.entry.quantityMin }}{{ listing.entry.quantityMax !== listing.entry.quantityMin ? '–' + listing.entry.quantityMax : '' }} 件
            {{ listing.entry.stars ? ' · ' + listing.entry.stars + ' 星' : '' }}
            {{ listing.entry.size === null ? '' : ' · ' + listing.entry.size + ' ' + (group.row.size?.unit ?? '') }}
          </text>
          <view class="market-consignment-identity">
            <view class="wiki-stack">
              <text>{{ listing.profile.nick || '—' }}</text>
              <text v-if="listing.profile.starCode" @click="copyCode(listing.profile.starCode)">星空码 {{ listing.profile.starCode }}</text>
              <text v-if="listing.profile.uid" @click="copyCode(listing.profile.uid)">UID {{ listing.profile.uid }}</text>
            </view>
            <text class="market-list-time wiki-muted">{{ quoteTime(listing.updatedAt, now) }}</text>
          </view>
          <button class="wiki-button" :disabled="busy" @click="soldOut(listing)">标记售罄</button>
        </view>
        <button v-if="offers[group.key]?.nextCursor" class="wiki-button" :disabled="busy"
          @click="run(() => quotes([group.key], offers[group.key].nextCursor))">更多报价</button>
      </CatalogCard>
    </view>
    <!-- #endif -->
    <WikiPager :page="page" :pages="Math.ceil(results.length / size)" @change="page = $event" />
  </view>
</template>

<style scoped>
/* #ifndef H5 */
.market-consignment-identity { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px; overflow-wrap: anywhere; }
.market-list-time { white-space: nowrap; text-align: left; }
/* #endif */
/* #ifdef H5 */
.consignment-personal-scroll { max-height: 50vh; overflow: auto; }
.consignment-personal-table th, .consignment-personal-table td { padding: 5px; }
.consignment-personal-actions { min-width: 7rem; }
.consignment-personal-actions button { margin: 2px; }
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
/* #endif */
</style>
