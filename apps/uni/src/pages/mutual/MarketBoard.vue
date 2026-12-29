<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { isCropQuote, isShareableShopItem, PERSONAL_SHOP_SHELF } from "../../../../../functions/_lib/catalog.ts";
import type { CropPost, MarketCatalog, MarketChannel, PeriodInfo, Publisher, ShopPage, ShopPost } from "../../../../../functions/_lib/types.ts";
import { identityKey } from "../../../../../functions/_lib/merge.ts";
import { shareAllCropsText, shareListingText, sharePersonalText } from "../../../../../src/lib/market-share-text.ts";
import { copyShare } from "../../shared/copy-share";
import { asset } from "../../shared/assets";
import { useMobileFeed } from '../../shared/mobile-feed';
import { loadMarketFirst, useMarketBatch } from "../../shared/market-render";
import { peekCrops, peekShopPage, fetchShopPage, marketList, type ShopFilters } from "../../shared/market-api";
import { readPersonalMarket, savePersonalMarket, type PersonalMarketItem } from "../../shared/market-profile";
import { matchesTerms, searchTerms } from "../../shared/search";
import type { IconTier } from "../../../../../src/lib/catalog-quality";
import MarketDialog from "./MarketDialog.vue";
import MarketListing from "../../components/MarketListing.vue";
import IndexPicker from "../../components/IndexPicker.vue";
import SearchField from "../../components/SearchField.vue";
import WikiLink from "../../components/WikiLink.vue";
import { loadMarketCatalog, loadVersionedData } from "../../shared/data";
import type { GardeningData } from "../../shared/gardening";
import MarketCropShopPublish from "./MarketCropShopPublish.vue";
import WikiButton from "../../components/WikiButton.vue";
import WikiImage from "../../components/WikiImage.vue";
import WikiIcon from "../../components/WikiIcon.vue";

defineOptions({ options: { styleIsolation: "apply-shared" } });

const props = defineProps<{ channel: MarketChannel; initialShopFilters?: ShopFilters }>();
const crops = props.channel === "crops";
const title = crops ? "今日菜价" : "格连商店互助";
const catalog = ref<MarketCatalog>();
const posts = ref<CropPost[]>([]);
const shopResult = ref<{ queryKey: string; page: ShopPage; groups: MarketGroup[] }>();
const period = ref<PeriodInfo>();
const now = ref(Date.now());
let clockOffset = 0;
let expiredThrough = "";
let retryAt = 0;
let timer: ReturnType<typeof setInterval>;
const busy = ref(false);
const error = ref("");
const notice = ref("");
const publishOpen = ref(false);
const seed = ref(props.initialShopFilters?.seed);
const keyword = ref(seed.value === undefined ? props.initialShopFilters?.q ?? "" : String(seed.value));
const draft = ref(keyword.value);
const shelf = ref(props.initialShopFilters?.shelf ?? "");
function submitSearch(query: string) {
  const previous = shopQueryKey.value;
  seed.value = undefined;
  keyword.value = query;
  if (!crops && shopQueryKey.value === previous) void refresh(false);
}
const showFilters = ref(false);
// #ifdef H5
showFilters.value = !matchMedia("(max-width: 760px)").matches;
// #endif
const seedsExpanded = ref(false);
const garden = ref<GardeningData>();
const bought = ref<number[]>([]);
const seedKey = "planet:market:shop:seed-checklist";
const seedGroups = computed(() => {
  const labels = new Map<number, string>();
  if (!garden.value) return [];
  const categories = new Map(garden.value.gathering.map(item => [item.id, item.category]));
  for (const chain of garden.value.chains) {
    const category = categories.get(chain.stages[chain.stages.length - 1]?.id ?? -1);
    if (category === "树木" || chain.initialEffect === "ITEM_USE_EFFECT_PLANT_TREE_SEEDLING") labels.set(chain.seedId, "树木");
    else if (category === "灌木") labels.set(chain.seedId, "灌木");
    else if (chain.flower) labels.set(chain.seedId, "花卉");
  }
  for (const crop of garden.value.crops) labels.set(crop.seedId, "作物");
  return ["作物", "花卉", "树木", "灌木"].map(label => ({ label, items: shopOptions.value.filter(item => labels.get(item.itemId) === label) })).filter(group => group.items.length);
});
function selectSeed(id: number, name: string) {
  seed.value = seed.value === id ? undefined : id;
  draft.value = keyword.value = seed.value === undefined ? "" : name;
  shelf.value = "";
}
function resetShopFilters() {
  shelf.value = "";
  draft.value = "";
  submitSearch("");
}
function markBought(id: number) {
  if (!period.value) return;
  bought.value = bought.value.includes(id) ? bought.value.filter(value => value !== id) : [...bought.value, id];
  const saved = { period: period.value.period, ids: bought.value };
  // #ifdef H5
  try { localStorage.setItem(seedKey, JSON.stringify(saved)); } catch { uni.showToast({ title: "未能保存种子清单", icon: "none" }); }
  // #endif
  // #ifndef H5
  try { uni.setStorageSync(seedKey, saved); } catch { uni.showToast({ title: "未能保存种子清单", icon: "none" }); }
  // #endif
}
watch(() => period.value?.period, value => {
  if (crops) return;
  if (!value) { bought.value = []; return; }
  try {
    let saved;
    // #ifdef H5
    saved = JSON.parse(localStorage.getItem(seedKey) ?? "null");
    // #endif
    // #ifndef H5
    saved = uni.getStorageSync(seedKey);
    // #endif
    bought.value = saved?.period === value && Array.isArray(saved.ids) ? saved.ids : [];
  } catch { bought.value = []; }
});
const shopQuery = computed(() => ({ q: keyword.value.trim(), shelf: shelf.value, seed: seed.value }));
const shopQueryKey = computed(() => JSON.stringify(shopQuery.value));
let requestedShopQuery = "";
const personalOnly = ref(false);
const personal = ref(readPersonalMarket(props.channel, ""));
const account = ref(0);
const accounts = computed(() => personal.value.shops.map(({ profile }) => [profile.nick, profile.starCode, profile.uid].filter(Boolean).join(" · ")));
const filterIndex = ref(0);
const cropOptions = computed(() => catalog.value?.crops.crops ?? []);
const shopOptions = computed(() => (catalog.value?.shop.items ?? []).filter(isShareableShopItem)
  .map(item => ({ ...item, tabs: item.tabs.filter(tab => tab !== PERSONAL_SHOP_SHELF) })));
const shopById = computed(() => new Map(shopOptions.value.map(item => [item.itemId, item])));
const shelves = computed(() => [...new Set(shopOptions.value.flatMap(item => item.tabs))]);
const cropNames = computed(() => cropOptions.value.map(crop => crop.name));
const filters = computed(() => ["全部作物", ...cropNames.value]);

function rankCrops(query = "", cropIndex = 0) {
  const terms = searchTerms(query);
  const selectedId = cropOptions.value[cropIndex - 1]?.cropId;
  const byItem = new Map<number, MarketGroup>(cropOptions.value.map(({ cropId, name, icon, iconTier }) =>
    [cropId, { id: cropId, name, icon, iconTier, tabs: [], rows: [] }]));
  for (const post of posts.value) {
    if (post.period !== period.value?.period) continue;
    for (const entry of post.entries) {
      const id = entry.cropId;
      const group = byItem.get(id);
      if (!group || !isCropQuote(entry.price) || (selectedId !== undefined && id !== selectedId)) continue;
      if (!matchesTerms(terms, group.name, id, post.profile.nick, post.profile.starCode, post.profile.uid)) continue;
      group.rows.push({ postId: post.id, profile: post.profile, entry, price: entry.price });
    }
  }
  return [...byItem.values()].filter(group => group.rows.length).map(group => {
    group.rows.sort((a, b) => b.price - a.price || b.entry.updatedAt - a.entry.updatedAt);
    return group;
  });
}
const allCropGroups = computed(() => rankCrops());
const cropGroups = computed(() => keyword.value || filterIndex.value ? rankCrops(keyword.value, filterIndex.value) : allCropGroups.value);
const visibleShop = computed(() => shopResult.value?.queryKey === shopQueryKey.value ? shopResult.value : undefined);
const groups = computed(() => crops ? cropGroups.value : visibleShop.value?.groups ?? []);
const renderedGroups = useMarketBatch(groups, [shopQueryKey, filterIndex, () => period.value?.period]);
// 倒计时每秒更新，报价的相对时间只精确到分钟。
const quoteNow = computed<number>(previous => {
  // #ifdef MP-WEIXIN
  if (previous !== undefined && Math.abs(now.value - previous) < 60_000) return previous;
  return now.value;
  // #endif
  // #ifndef MP-WEIXIN
  return now.value;
  // #endif
});
const hasMore = computed(() => {
  const page = visibleShop.value?.page;
  return Boolean(page && page.page * page.pageSize < page.matchedItems);
});

type MarketGroup = {
  id: number; name: string; icon: string | null; iconTier?: IconTier; qualityRank?: number;
  price?: number | null; tabs: string[]; rows: MarketRow[];
};
type MarketRow = {
  postId: string;
  profile: Publisher;
  entry: { updatedAt: number };
  price: number;
  inside?: boolean;
};

function shareAllCrops() {
  const best = allCropGroups.value.map(({ name, rows }) => ({ name, price: rows[0].price, profile: rows[0].profile }));
  if (!best.length) return uni.showToast({ title: "本时段还没有可以分享的报价", icon: "none" });
  return copyShare(shareAllCropsText(best, period.value?.period));
}

function shareGroup(group: MarketGroup) {
  if (!group.rows.length) return;
  return copyShare(shareListingText(props.channel, group.name, group.rows, period.value?.period, group.price));
}

const initialLoading = computed(() => {
  // #ifdef MP-WEIXIN
  return !period.value && !error.value;
  // #endif
  // #ifndef MP-WEIXIN
  return false;
  // #endif
});
const remaining = computed(() => period.value ? Math.max(0, Math.ceil((Date.parse(period.value.resetAt) - now.value) / 1000)) : 0);
const shortCountdown = computed(() => {
  const seconds = remaining.value;
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, "0")).join(":");
});
const countdown = computed(() => {
  const seconds = remaining.value;
  return `${Math.floor(seconds / 3600)} 小时 ${Math.floor(seconds / 60) % 60} 分 ${seconds % 60} 秒`;
});

let pendingPublish = "";
async function run(action: () => Promise<void>, message = "") {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  notice.value = message;
  try {
    await action();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "加载互助数据失败，请检查网络后重试";
  } finally {
    busy.value = false;
    if (pendingPublish) {
      const published = pendingPublish;
      pendingPublish = "";
      void refresh(true, published);
    }
  }
}

function expirePeriod() {
  if (!period.value) return;
  if (crops) publishOpen.value = false;
  expiredThrough = period.value.period;
  period.value = undefined;
  posts.value = [];
  shopResult.value = undefined;
  personal.value = { period: "", shops: [] };
  account.value = 0;
  retryAt = 0;
}

function syncPeriod(list: PeriodInfo & { now: string }) {
  if (period.value && Date.now() + clockOffset >= Date.parse(period.value.resetAt)) expirePeriod();
  if (list.period <= expiredThrough || (period.value && list.period < period.value.period) || Date.parse(list.resetAt) <= Date.parse(list.now)) {
    // #ifdef MP-WEIXIN
    if (!period.value && list.period > expiredThrough) expiredThrough = list.period;
    // #endif
    throw new Error("榜单已换期，请重试");
  }
  period.value = { period: list.period, resetAt: list.resetAt };
  clockOffset = Date.parse(list.now) - Date.now();
  now.value = Date.now() + clockOffset;
  if (personal.value.period !== list.period) {
    personal.value = readPersonalMarket(props.channel, list.period);
    account.value = 0;
  }
}

function showShopPage(page: ShopPage, queryKey: string, previous: MarketGroup[] = []) {
  const byItem = new Map<number, MarketGroup>();
  for (const id of page.itemIds) {
    const item = shopById.value.get(id);
    if (item) byItem.set(id, { id, name: item.name, icon: item.icon, price: item.price, qualityRank: item.qualityRank, tabs: item.tabs, rows: [] });
  }
  for (const { id: postId, profile, items } of page.posts) {
    for (const entry of items) {
      byItem.get(entry.itemId)?.rows.push({ postId, profile, entry, price: 0, inside: entry.inside });
    }
  }
  const merged = new Map(previous.map(group => [group.id, group]));
  for (const [id, group] of byItem) {
    group.rows.sort((a, b) => b.entry.updatedAt - a.entry.updatedAt);
    merged.set(id, group);
  }
  syncPeriod(page);
  shopResult.value = { queryKey, page, groups: [...merged.values()] };
}

async function load(fresh = false) {
  const directory = catalog.value ?? loadMarketCatalog<MarketCatalog>();
  if (crops) {
    let shown: CropPost[] | undefined;
    await loadMarketFirst(directory, marketList("crops", fresh, true), (data, list) => {
      if (shown === list.posts || pendingPublish) return;
      catalog.value = data;
      syncPeriod(list);
      posts.value = shown = list.posts;
    },
    fresh ? undefined : peekCrops,
    );
  } else {
    const queryKey = requestedShopQuery = shopQueryKey.value;
    const query = shopQuery.value;
    let shown: ShopPost[] | undefined;
    await loadMarketFirst(directory, fetchShopPage({ ...query, fresh, reuse: true }), (data, page) => {
      if (queryKey !== shopQueryKey.value || shown === page.posts || pendingPublish) return;
      catalog.value = data;
      showShopPage(page, queryKey);
      shown = page.posts;
    },
    fresh ? undefined : () => peekShopPage(query),
    );
  }
}

function refresh(fresh = true, message = "") {
  return run(() => load(fresh), message);
}

async function openPublish() {
  if (crops) {
    if (busy.value) return;
    // 页面可能已停留很久，发布以最新的完整榜单为准，不受搜索或分页影响。
    await refresh();
    if (error.value || personalOnly.value || !period.value || !allCropGroups.value.length) return;
  }
  publishOpen.value = true;
}

const mobile = useMobileFeed(() => {
  if (!crops && !busy.value && !error.value && hasMore.value) void loadMore();
});

function loadMore() {
  const current = visibleShop.value;
  if (!current || !hasMore.value) return;
  return run(async () => {
    const page = await fetchShopPage({ ...shopQuery.value, page: current.page.page + 1 });
    if (current.queryKey !== shopQueryKey.value) return;
    if (page.period !== current.page.period) {
      if (page.period > current.page.period) expirePeriod();
      await load(true);
    }
    else showShopPage(page, current.queryKey, current.groups);
  });
}

if (!crops) {
  watch([shopQueryKey, busy], ([queryKey, loading]) => {
    if (!loading && queryKey !== requestedShopQuery) void refresh(false);
  });
}

const gardenLoading = ref(false);
async function loadGarden() {
  if (garden.value || gardenLoading.value) return;
  gardenLoading.value = true;
  try { garden.value = await loadVersionedData<GardeningData>("gardening"); }
  catch { /* 清单不可用不影响榜单，重新展开可重试。 */ }
  finally { gardenLoading.value = false; }
}
watch(seedsExpanded, open => { if (open) void loadGarden(); });
onMounted(() => {
  void refresh(false);
  timer = setInterval(tick, 1000);
});
onUnmounted(() => clearInterval(timer));

function tick() {
  now.value = Date.now() + clockOffset;
  if (period.value && !remaining.value) expirePeriod();
  if (!period.value && expiredThrough && !busy.value && now.value >= retryAt) {
    retryAt = now.value + 30_000;
    return refresh();
  }
}

function remember(post: CropPost | ShopPost) {
  if (post.period <= expiredThrough || post.period < personal.value.period ||
      (period.value && post.period <= period.value.period && Date.now() + clockOffset >= Date.parse(period.value.resetAt))) return;
  const saved = readPersonalMarket(props.channel, post.period);
  const who = identityKey(post.profile);
  const owner = saved.shops.find(row => identityKey(row.profile) === who);
  const items = new Map(owner?.items.map(item => [item.itemId, item]));
  const catalogCrops = new Map(cropOptions.value.map(row => [row.cropId, row]));
  const removedAt = { ...owner?.removedAt };
  const published: PersonalMarketItem[] = "entries" in post ? post.entries.map(({ cropId, updatedAt, price }) => ({
    itemId: cropId, updatedAt, price, name: catalogCrops.get(cropId)?.name ?? String(cropId), icon: catalogCrops.get(cropId)?.icon,
  })) : post.items.map(({ itemId, updatedAt, inside }) => ({
    itemId, updatedAt, inside, name: shopById.value.get(itemId)?.name ?? String(itemId), icon: shopById.value.get(itemId)?.icon,
  }));
  for (const row of published) {
    if (row.updatedAt <= (removedAt[row.itemId] ?? -Infinity) || row.updatedAt < (items.get(row.itemId)?.updatedAt ?? -Infinity)) continue;
    delete removedAt[row.itemId];
    items.set(row.itemId, row);
  }
  const next = { profile: post.profile, items: [...items.values()], ...(Object.keys(removedAt).length ? { removedAt } : {}) };
  const shops = [next, ...saved.shops.filter(row => row !== owner)];
  const current = { period: post.period, shops };
  let warning = "";
  try {
    if (!savePersonalMarket(props.channel, current)) return;
  } catch { warning = "发布成功，本地记录暂时无法保存"; }
  personal.value = current;
  account.value = 0;
  return warning;
}

function completePublish(post: CropPost | ShopPost) {
  const message = remember(post) || "发布成功";
  publishOpen.value = false;
  notice.value = message;
  // #ifdef MP-WEIXIN
  if (busy.value) {
    pendingPublish = message;
    return;
  }
  // #endif
  void refresh(true, message);
}
const personalItems = computed(() => remaining.value ? personal.value.shops[account.value]?.items ?? [] : []);
const shopSections = computed(() => [false, true].map(insideShop => ({
  inside: insideShop, items: personalItems.value.filter(item => Boolean(item.inside) === insideShop),
})));

function removeLocalShopItem(id: number) {
  const selectedOwner = personal.value.shops[account.value];
  if (!selectedOwner || !remaining.value) return;
  const latest = readPersonalMarket("shop", personal.value.period);
  const key = identityKey(selectedOwner.profile);
  const shops = latest.shops.map(owner => {
    if (identityKey(owner.profile) !== key) return owner;
    const removed = owner.items.find(item => item.itemId === id);
    if (!removed) return owner;
    // 保留删除时的商品版本，迟到的同版本响应不能恢复它。
    return { ...owner, items: owner.items.filter(item => item.itemId !== id),
      removedAt: { ...owner.removedAt, [id]: removed.updatedAt } };
  });
  const updated = { ...latest, shops };
  try {
    if (!savePersonalMarket("shop", updated)) { void refresh(); return; }
    personal.value = updated;
    account.value = Math.max(0, shops.findIndex(owner => identityKey(owner.profile) === key));
  } catch {
    uni.showToast({ title: "无法更新本地商品记录，请稍后重试", icon: "none" });
  }
}

function sharePersonalMarket() {
  const owner = personal.value.shops[account.value];
  if (!owner || !personalItems.value.length) return;
  return copyShare(sharePersonalText(props.channel, owner.profile, personalItems.value, personal.value.period));
}

</script>

<template>
    <view :data-market-page="channel">
      <view class="detail-sheet market-hero">
        <view class="section-head">
          <view class="section-title-group">
            <WikiImage alt="" class="official-star-bullet" :src="asset('official/star-brown.png')" mode="aspectFit" />
            <text class="section-title">{{ crops ? title : '格连商店' }}</text>
            <text v-if="crops ? period : visibleShop" class="portal-count-pill">{{ crops ? groups.length : visibleShop?.page.matchedItems }} 项</text>
          </view>
          <view v-if="period" class="detail-text"
            :title="crops ? '每日 06:00、12:00、20:00 换价' : '每日 06:00 换新'">
            <text class="tag tag-blue"><text class="countdown-long">剩余{{ countdown }}后清空</text><text class="countdown-short">{{ shortCountdown }} 后清空</text></text>
          </view>
          <view class="market-hero-actions">
            <WikiLink v-if="!crops" class="btn-storybook" href="/shop/">商店图鉴</WikiLink>
            <WikiButton v-if="crops && period" class="btn btn-storybook" @click="shareAllCrops">分享今日菜价</WikiButton>
            <WikiButton v-if="catalog" type="button" class="btn-storybook" aria-haspopup="dialog" @click="personalOnly = true">{{ crops ? '我的菜价' : '我的商品' }}</WikiButton>
            <WikiButton v-if="catalog" type="button" class="btn-storybook btn-storybook-yellow" aria-haspopup="dialog"
              :disabled="crops && (busy || !period || !allCropGroups.length)" @click="openPublish">{{ crops ? '发布菜价' : '发布商品' }}</WikiButton>
          </view>
        </view>
        <text v-if="notice" role="status">{{ notice }}</text>
        <view v-if="error && !publishOpen" class="wiki-row" role="alert">
          <text class="market-error">{{ error }}</text>
          <WikiButton class="wiki-button" :disabled="busy" @click="refresh()">重试</WikiButton>
        </view>
      </view>
      <view v-if="initialLoading" class="detail-sheet market-empty" role="status">{{ crops ? '正在读取菜价…' : '正在读取商品…' }}</view>
      <MarketDialog v-if="catalog && personalOnly" :panel="crops ? 'market-my-crops' : 'market-my-shop'"
        :title="crops ? '我的菜价' : '我的商品'"
        :hint="crops ? '本机当前时段发布的报价，每天 06:00、12:00、20:00 换价' : '本机当前时段发布的商品，每天 06:00 换新'"
        @close="personalOnly = false">
        <template #title-action>
          <WikiButton v-if="personalItems.length" class="btn-storybook btn-storybook-yellow" type="button" @click="sharePersonalMarket">分享</WikiButton>
        </template>
        <IndexPicker v-if="accounts.length" v-model="account" :options="accounts" label="选择发布账号" />
        <template v-if="crops">
          <view v-if="!personalItems.length" class="detail-text">本周期暂无个人发布记录</view>
          <view v-else class="market-personal-list market-rows">
            <view v-for="item in personalItems" :key="item.itemId" class="market-crop-row">
              <view class="market-crop-name"><WikiImage mode="aspectFit" v-if="item.icon" :src="asset(item.icon)" class="thumb-sm" alt="" />{{ item.name }}</view>
              <view class="market-chip-ref">{{ item.price }} 碎钱</view>
            </view>
          </view>
        </template>
        <view v-for="(section, index) in crops ? [] : shopSections" :key="index" class="personal-shop-section">
          <text class="market-subtitle">{{ section.inside ? '内部商品' : '外部商品' }}</text>
          <view class="market-chips personal-shop-chips" :class="{ inside: section.inside }">
            <view v-if="!section.items.length" class="market-chip-ref">暂无商品</view>
            <view v-for="item in section.items" :key="item.itemId" class="market-chip">
              <WikiImage mode="aspectFit" v-if="item.icon" :src="asset(item.icon)" class="thumb-sm" alt="" />
              <view class="market-chip-name">{{ item.name }}</view>
              <WikiButton class="icon-btn" type="button" :aria-label="'移除 ' + item.name" @click="removeLocalShopItem(item.itemId)">✕</WikiButton>
            </view>
          </view>
        </view>
      </MarketDialog>
      <view v-if="catalog && period" class="wiki-section" :aria-label="crops ? '菜价榜单' : '在售榜单'">
        <view v-if="!crops" class="toolbar filter-panel market-filters">
          <view class="filter-search-row">
            <SearchField v-model="draft" class="filter-search-box" label="搜索上架商品名称或拼音首字母"
              placeholder="搜索物品名或拼音首字母…" clearable :active="Boolean(keyword)" @submit="submitSearch" />
            <view class="filter-quick-tools">
              <WikiButton type="button" class="filter-collapse-btn" :aria-expanded="showFilters" @click="showFilters = !showFilters">{{ showFilters ? '收起筛选 ▴' : '展开筛选 ▾' }}</WikiButton>
              <WikiButton v-if="shelf || keyword || draft.trim()" type="button" class="filter-reset-btn" @click="resetShopFilters">重置筛选</WikiButton>
            </view>
          </view>
          <view v-show="showFilters" class="filter-collapsible" data-ready>
            <view class="filter-panel-rows"><view class="filter-group-row"><view class="filter-group-label">货架</view>
              <view class="filter-group-pills" role="group" aria-label="按货架筛选">
                <WikiButton v-for="option in ['', ...shelves]" :key="option" type="button" class="filter-pill" :class="{ active: shelf === option }"
                  :aria-pressed="shelf === option" @click="shelf = option">{{ option || '全部' }}</WikiButton>
              </view>
            </view></view>
          </view>
        </view>
        <view v-if="!crops" class="staples-drawer shop-seed-checklist" aria-label="今日已购种子">
          <WikiButton class="staples-head" :aria-expanded="seedsExpanded" @click="seedsExpanded = !seedsExpanded">
            <WikiImage class="official-star-bullet" :src="asset('official/star-brown.png')" alt="" mode="aspectFit" />
            <text>今日已购种子</text><text class="staples-toggle-hint">展开/收起 {{ seedsExpanded ? '▴' : '▾' }}</text>
          </WikiButton>
          <view v-if="seedsExpanded" class="shop-seed-body">
            <text v-if="!garden" class="wiki-muted">{{ gardenLoading ? '正在读取种子清单…' : '种子清单暂不可用' }}</text>
            <view v-for="group in seedGroups" :key="group.label" class="shop-seed-group">
              <text class="market-subtitle">{{ group.label }}</text>
              <view class="shop-seed-row">
                <view v-for="item in group.items" :key="item.itemId" class="shop-seed-card" :class="{ active: seed === item.itemId }">
                  <WikiButton type="button" class="shop-seed-filter" :aria-pressed="seed === item.itemId" @click="selectSeed(item.itemId, item.name)">
                    <WikiImage mode="aspectFit" v-if="item.icon" :src="asset(item.icon)" alt="" class="shop-seed-icon" loading="lazy" /><text class="seed-name">{{ item.name }}</text>
                  </WikiButton>
                  <WikiButton type="button" class="entry-icon-btn is-collect" :class="{ active: bought.includes(item.itemId) }" :aria-label="'标记已购：' + item.name"
                    :disabled="!period" :aria-pressed="bought.includes(item.itemId)" @click="markBought(item.itemId)"><WikiIcon name="check" /></WikiButton>
                </view>
              </view>
            </view>
          </view>
        </view>
        <view v-if="crops && (groups.length || keyword || filterIndex)" class="market-toolbar">
          <SearchField v-model="draft" class="market-search" input-class="market-input" clearable :active="Boolean(keyword)"
            label="搜索菜价" placeholder="搜索作物名或发布人" @submit="submitSearch" />
          <IndexPicker v-model="filterIndex" :options="filters" label="按作物筛选" />
        </view>
        <view v-if="!groups.length && !error && (busy || (!crops && !visibleShop))" class="detail-sheet market-empty" role="status">{{ crops ? '正在读取菜价…' : '正在加载商品…' }}</view>
        <view v-else-if="!error && !groups.length && (crops || visibleShop)" class="detail-sheet market-empty" role="status">
          <template v-if="crops && !allCropGroups.length">
            <view class="detail-text">本时段暂无菜价，有报价后才能发布。</view>
            <WikiButton class="wiki-button" @click="refresh()">刷新菜价</WikiButton>
          </template>
          <view v-else class="detail-text" style="margin:0">{{ crops || keyword || shelf ? '没有符合筛选条件的发布' : '今天还没有谷民分享上架商品，欢迎发布你家商店的货架。' }}</view>
        </view>
        <view v-if="!crops" class="market-list-intro">
          <view class="market-position-legend" role="group" aria-label="商店位置颜色说明">
            <text>颜色说明</text>
            <view class="market-legend-item"><view class="market-swatch inside" data-position-color="inside" aria-hidden="true"></view>商店内部</view>
            <view class="market-legend-item"><view class="market-swatch outside" data-position-color="outside" aria-hidden="true"></view>商店外部</view>
          </view>
        </view>
        <view class="grid compact-grid market-listings" data-list>
          <MarketListing v-for="group in renderedGroups" :key="group.id" :kind="channel" :name="group.name" :icon="group.icon"
            :tier="group.iconTier" :quality-rank="group.qualityRank" :price="group.price"
            :can-share="!!group.rows.length" @share="shareGroup(group)"
            :rows="group.rows" :now="quoteNow" />
        </view>
        <view v-if="hasMore" class="market-more">
          <text v-if="mobile && !error" role="status">{{ busy ? '加载中…' : '上滑加载更多' }}</text>
          <WikiButton v-else class="wiki-button" :disabled="busy" @click="loadMore">{{ busy ? '加载中…' : '加载更多' }}</WikiButton>
        </view>
      </view>

      <MarketCropShopPublish v-if="publishOpen && catalog" :crops="crops" :catalog="catalog" :posts="posts" :period="period?.period" :shop="shopOptions"
        @close="publishOpen = false" @published="completePublish" />
    </view>
</template>

<style scoped>
.market-toolbar, .market-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.market-empty { padding: 26px; text-align: center; }
.market-toolbar { margin-bottom: 10px; }
.market-toolbar .market-search { flex: 1 1 185px; max-width: 360px; }
.market-more { display: flex; justify-content: center; margin-top: 12px; }
.market-error { color: var(--coral-ink); font-weight: 700; }
.countdown-short { display: none; }
@media (max-width: 420px) {
  .countdown-long { display: none; }
  .countdown-short { display: inline; }
}
  .market-personal-list { max-height: 50vh; overflow-y: auto; margin: 0; }
  .market-personal-list .market-crop-row { grid-template-columns: minmax(0, 1fr) auto; }
  .personal-shop-section .market-subtitle { margin: 0; font-size: 14px; }
  .personal-shop-chips { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; max-height: 26vh; overflow: auto; }
  .personal-shop-chips .market-chip { flex-wrap: wrap; align-content: flex-start; }
  .personal-shop-chips.inside .market-chip { background: var(--market-inside-bg); }
  .personal-shop-chips .icon-btn { margin-inline-start: auto; }
  .shop-seed-checklist {
    min-width: 0;
    margin: 10px 0;
  }
  .shop-seed-body {
    display: grid;
    gap: 14px;
    padding: 10px 12px 12px;
  }
  .shop-seed-group { min-width: 0; }
  .shop-seed-group .market-subtitle { margin: 0 0 6px; font-size: .95rem; }
  .shop-seed-row {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 5px;
  }
  .shop-seed-card .seed-name { min-width: 0; white-space: normal; word-break: break-all; }
  @media (min-width: 540px) {
    .shop-seed-row { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  }
  @media (min-width: 740px) {
    .shop-seed-row { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  }
  /* #ifdef H5 */
  @media (min-width: 901px) {
    .shop-seed-row { grid-template-columns: repeat(auto-fill, minmax(min(100%, 184px), 1fr)); gap: 8px; }
  }
  /* #endif */
  .shop-seed-card {
    display: flex;
    align-items: center;
    min-width: 0;
    padding: 2px 4px;
    border: 1px solid var(--line-soft);
    border-radius: 10px;
    background: var(--paper-card);
  }
  .shop-seed-card.active { border-color: var(--yellow-hover); background: var(--yellow-soft); }
  .shop-seed-filter {
    display: flex;
    align-items: center;
    gap: 5px;
    flex: 1;
    min-width: 0;
    min-height: 28px;
    padding: 0 4px;
    border: 0;
    background: none;
    color: var(--ink);
    text-align: left;
    font-size: 13.5px;
    font-weight: 800;
    line-height: 1.25;
  }
  /* #ifdef H5 */
  .shop-seed-filter:is(:hover, :focus-visible) .seed-name { text-decoration: underline; }
  /* #endif */
  .shop-seed-card .entry-icon-btn { width: 28px; height: 28px; min-width: 28px; padding: 0; flex: none; cursor: pointer; }

@media (max-width: 460px) { .market-filters .filter-search-row { flex-wrap: wrap; } }
</style>
