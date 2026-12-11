<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from "vue";
import { isShareableShopItem, PERSONAL_SHOP_SHELF } from "../../../../functions/_lib/catalog.ts";
import type { CropPost, MarketCatalog, MarketChannel, PeriodInfo, Publisher, ShopPage, ShopPost } from "../../../../functions/_lib/types.ts";
import { identityKey } from "../../../../functions/_lib/merge";
import { LIMITS, normalizeProfile } from "../../../../functions/_lib/validate.ts";
import { asset } from "../shared/assets";
import { fetchJson } from "../shared/http";
import { fetchShopPage, marketList, MarketApiError, publishCrops, publishShop, reactToMarket, type ShopFilters } from "../shared/market-api";
import { readMarketProfile, readPersonalMarket, saveMarketProfile, savePersonalMarket, type PersonalMarketItem } from "../shared/market-profile";
import { matchesTerms, searchTerms } from "../shared/search";
import FilterPicker from "./FilterPicker.vue";
import WikiLink from "./WikiLink.vue";
// #ifdef H5
import { loadVersionedData } from "../shared/data";
import type { GardeningData } from "../shared/gardening";
import WikiIcon from "./WikiIcon.vue";
// #endif

const props = defineProps<{ channel: MarketChannel; initialShopFilters?: ShopFilters }>();
const crops = props.channel === "crops";
const title = crops ? "今日菜价" : "格连商店互助";
const profile = reactive(readMarketProfile());
const catalog = ref<MarketCatalog>();
const posts = ref<CropPost[]>([]);
const shopResult = ref<{ queryKey: string; page: ShopPage; groups: MarketGroup[] }>();
const period = ref<PeriodInfo>();
const now = ref(Date.now());
let clockOffset = 0;
let refreshedPeriod = "";
let timer: ReturnType<typeof setInterval>;
const busy = ref(false);
const error = ref("");
const notice = ref("");
const publishOpen = ref(false);
const seed = ref(props.initialShopFilters?.seed);
const keyword = ref(seed.value === undefined ? props.initialShopFilters?.q ?? "" : String(seed.value));
const shelf = ref(props.initialShopFilters?.shelf ?? "");
// #ifdef H5
const showFilters = ref(!matchMedia("(max-width: 760px)").matches);
const garden = ref<GardeningData>();
const bought = ref<number[]>([]);
const seedKey = "planet:market:shop:seed-checklist";
const seedGroups = computed(() => {
  const labels = new Map<number, string>();
  if (!garden.value) return [];
  const categories = new Map(garden.value.gathering.map(item => [item.id, item.category]));
  for (const chain of garden.value.chains) {
    const category = categories.get(chain.stages.at(-1)?.id ?? -1);
    if (category === "树木" || chain.initialEffect === "ITEM_USE_EFFECT_PLANT_TREE_SEEDLING") labels.set(chain.seedId, "树木");
    else if (category === "灌木") labels.set(chain.seedId, "灌木");
    else if (chain.flower) labels.set(chain.seedId, "花卉");
  }
  for (const crop of garden.value.crops) labels.set(crop.seedId, "作物");
  return ["作物", "花卉", "树木", "灌木"].map(label => ({ label, items: shopOptions.value.filter(item => labels.get(item.itemId) === label) }));
});
function selectSeed(id: number, name: string) {
  seed.value = seed.value === id ? undefined : id;
  keyword.value = seed.value === undefined ? "" : name;
}
function clearShopSearch() { keyword.value = ""; seed.value = undefined; }
function markBought(id: number) {
  if (!period.value) return;
  bought.value = bought.value.includes(id) ? bought.value.filter(value => value !== id) : [...bought.value, id];
  localStorage.setItem(seedKey, JSON.stringify({ period: period.value.period, ids: bought.value }));
}
watch(() => period.value?.period, value => {
  if (crops || !value) return;
  try {
    const saved = JSON.parse(localStorage.getItem(seedKey) ?? "null");
    bought.value = saved?.period === value && Array.isArray(saved.ids) ? saved.ids : [];
  } catch { bought.value = []; }
});
// #endif
const shopQuery = computed(() => ({ q: keyword.value.trim(), shelf: shelf.value, seed: seed.value }));
const shopQueryKey = computed(() => JSON.stringify(shopQuery.value));
let requestedShopQuery = "";
const personalOnly = ref(false);
const personal = ref(readPersonalMarket(props.channel, ""));
const account = ref(0);
const itemSearch = ref("");
const filterIndex = ref(0);
const cropIndex = ref(-1);
const price = ref("");
const selected = ref<number[]>([]);
const inside = reactive<Record<number, boolean>>({});
const actions = { like: ["点赞", "pp_wiki_market_liked"], report: ["举报", "pp_wiki_market_reported"] } as const;
type Reaction = keyof typeof actions;
const votes = reactive({ like: readActions("like"), report: readActions("report") });

function readActions(kind: Reaction): Set<string> {
  const [, key] = actions[kind];
  try {
    // #ifdef H5
    return new Set(JSON.parse(localStorage.getItem(key) ?? "[]"));
    // #endif
    // #ifndef H5
    return new Set(uni.getStorageSync(key) || []);
    // #endif
  } catch {
    return new Set();
  }
}

function saveActions(kind: Reaction) {
  const [, key] = actions[kind];
  try {
    // #ifdef H5
    localStorage.setItem(key, JSON.stringify([...votes[kind]]));
    // #endif
    // #ifndef H5
    uni.setStorageSync(key, [...votes[kind]]);
    // #endif
  } catch {
    // 当前页面仍保留操作状态。
  }
}

const cropOptions = computed(() => catalog.value?.crops.crops ?? []);
const shopOptions = computed(() => (catalog.value?.shop.items ?? []).filter(isShareableShopItem)
  .map(item => ({ ...item, tabs: item.tabs.filter(tab => tab !== PERSONAL_SHOP_SHELF) })));
const shopById = computed(() => new Map(shopOptions.value.map(item => [item.itemId, item])));
const shelves = computed(() => [...new Set(shopOptions.value.flatMap(item => item.tabs))]);
const cropNames = computed(() => cropOptions.value.map(crop => crop.name));
const filters = computed(() => ["全部作物", ...cropNames.value]);
const selectedCrop = computed(() => cropOptions.value[cropIndex.value]);
const range = computed(() => {
  const crop = selectedCrop.value;
  if (!crop || !catalog.value) return;
  return { min: crop.priceMin ?? catalog.value.crops.priceMin, max: crop.priceMax ?? catalog.value.crops.priceMax };
});
const shopMatches = computed(() => {
  const terms = searchTerms(itemSearch.value);
  return shopOptions.value.filter(item => matchesTerms(terms, item.name, ...item.tabs, item.itemId));
});
const itemPageSize = 40;
const itemLimit = ref(itemPageSize);

function rankCrops(query = "", cropIndex = 0) {
  const terms = searchTerms(query);
  const selectedId = cropOptions.value[cropIndex - 1]?.cropId;
  const byItem = new Map<number, MarketGroup>(cropOptions.value.map(({ cropId, name, icon }) =>
    [cropId, { id: cropId, name, icon, tabs: [], rows: [] }]));
  for (const post of posts.value) {
    for (const entry of post.entries) {
      const id = entry.cropId;
      const group = byItem.get(id);
      if (!group || (selectedId !== undefined && id !== selectedId)) continue;
      if (!matchesTerms(terms, group.name, id, post.profile.nick, post.profile.starCode, post.profile.uid)) continue;
      group.rows.push({ postId: post.id, profile: post.profile, entry, price: entry.price });
    }
  }
  return [...byItem.values()].filter(group => group.rows.length).map(group => {
    group.rows.sort((a, b) => b.price - a.price || b.entry.likes - a.entry.likes ||
      a.entry.reports - b.entry.reports || b.entry.updatedAt - a.entry.updatedAt);
    return group;
  });
}
const cropGroups = computed(() => rankCrops(keyword.value, filterIndex.value));
const visibleShop = computed(() => shopResult.value?.queryKey === shopQueryKey.value ? shopResult.value : undefined);
const groups = computed(() => crops ? cropGroups.value : visibleShop.value?.groups ?? []);
const hasMore = computed(() => {
  const page = visibleShop.value?.page;
  return Boolean(page && page.page * page.pageSize < page.matchedItems);
});

type MarketGroup = { id: number; name: string; icon: string | null; tabs: string[]; rows: MarketRow[] };
type MarketRow = {
  postId: string;
  profile: Publisher;
  entry: { likes: number; reports: number; updatedAt: number };
  price: number;
  inside?: boolean;
};

// #ifdef H5
function quoteLine(row: MarketRow) {
  const { nick, starCode, uid } = row.profile;
  return [crops ? `${row.price.toLocaleString("zh-CN")} 碎钱` : row.inside ? "店内" : "店外",
    nick || "神秘谷民", starCode && `星空码 ${starCode}`, uid && `UID ${uid}`].filter(Boolean).join(" · ");
}

async function shareMarket(title: string, lines: string[]) {
  if (!lines.length) {
    uni.showToast({ title: "本时段还没有可以分享的报价", icon: "none" });
    return;
  }
  const content = document.createElement("section");
  content.className = "detail-sheet";
  const heading = document.createElement("h2");
  heading.className = "section-title";
  heading.textContent = title;
  const list = document.createElement("ul");
  for (const line of lines) {
    const row = document.createElement("li");
    row.className = "market-list-row";
    row.textContent = line;
    list.append(row);
  }
  content.append(heading, list);
  const { openShareImage } = await import("../../../../src/scripts/share-image");
  await openShareImage({ title, lines, content }, title => uni.showToast({ title, icon: "none" }));
}

function shareAllCrops() {
  return shareMarket("今日菜价", rankCrops().map(({ name, rows }) => `${name} · ${quoteLine(rows[0])}`));
}
// #endif

const remaining = computed(() => period.value ? Math.max(0, Math.ceil((Date.parse(period.value.resetAt) - now.value) / 1000)) : 0);
const countdown = computed(() => {
  const seconds = remaining.value;
  return `${Math.floor(seconds / 3600)} 小时 ${Math.floor(seconds / 60) % 60} 分 ${seconds % 60} 秒`;
});

async function run(action: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  notice.value = "";
  try {
    await action();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "加载互助数据失败，请检查网络后重试";
  } finally {
    busy.value = false;
  }
}

function syncPeriod(list: PeriodInfo & { now: string }) {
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
    if (item) byItem.set(id, { id, name: item.name, icon: item.icon, tabs: item.tabs, rows: [] });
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
  shopResult.value = { queryKey, page, groups: [...merged.values()] };
  syncPeriod(page);
}

async function load(fresh = false) {
  const directory = catalog.value ?? fetchJson<MarketCatalog>("/data/market/catalog.json");
  if (crops) {
    const [data, list] = await Promise.all([directory, marketList("crops", fresh)]);
    catalog.value = data;
    posts.value = list.posts;
    syncPeriod(list);
  } else {
    const queryKey = requestedShopQuery = shopQueryKey.value;
    const [data, page] = await Promise.all([directory, fetchShopPage({ ...shopQuery.value, fresh })]);
    catalog.value = data;
    showShopPage(page, queryKey);
  }
}

function refresh(fresh = true) {
  return run(() => load(fresh));
}

function loadMore() {
  const current = visibleShop.value;
  if (!current || !hasMore.value) return;
  return run(async () => {
    const page = await fetchShopPage({ ...shopQuery.value, page: current.page.page + 1 });
    if (page.period !== current.page.period) await load(true);
    else showShopPage(page, current.queryKey, current.groups);
  });
}

if (!crops) {
  watch([shopQueryKey, busy], ([queryKey, loading], _, onCleanup) => {
    if (loading || queryKey === requestedShopQuery) return;
    const pending = setTimeout(() => void refresh(false), 180);
    onCleanup(() => clearTimeout(pending));
  });
}

onMounted(() => {
  void refresh(false);
  // #ifdef H5
  if (!crops) void loadVersionedData<GardeningData>("gardening").then(data => { garden.value = data; }, () => {});
  // #endif
  timer = setInterval(() => {
    now.value = Date.now() + clockOffset;
    if (period.value && !remaining.value && !busy.value && refreshedPeriod !== period.value.period) {
      refreshedPeriod = period.value.period;
      void refresh();
    }
  }, 1000);
});
onUnmounted(() => clearInterval(timer));

function toggleItem(id: number) {
  if (selected.value.includes(id)) selected.value = selected.value.filter(item => item !== id);
  else if (selected.value.length < LIMITS.shopItemsMax) selected.value = [...selected.value, id];
  else error.value = `一次最多添加 ${LIMITS.shopItemsMax} 件商品`;
}

function remember(post: CropPost | ShopPost) {
  const saved = readPersonalMarket(props.channel, post.period);
  const who = identityKey(post.profile);
  const owner = saved.shops.find(row => identityKey(row.profile) === who);
  const items = new Map(owner?.items.map(item => [item.itemId, item]));
  const catalogCrops = new Map(cropOptions.value.map(row => [row.cropId, row]));
  const published: PersonalMarketItem[] = "entries" in post ? post.entries.map(({ cropId, updatedAt, price }) => ({
    itemId: cropId, updatedAt, price, name: catalogCrops.get(cropId)?.name ?? String(cropId), icon: catalogCrops.get(cropId)?.icon,
  })) : post.items.map(({ itemId, updatedAt, inside }) => ({
    itemId, updatedAt, inside, name: shopById.value.get(itemId)?.name ?? String(itemId), icon: shopById.value.get(itemId)?.icon,
  }));
  for (const row of published) items.set(row.itemId, row);
  const shops = [{ profile: post.profile, items: [...items.values()] }, ...saved.shops.filter(row => row !== owner)];
  const current = { period: post.period, shops };
  personal.value = current;
  account.value = 0;
  try { savePersonalMarket(props.channel, current); }
  catch { notice.value = "发布成功，本地记录暂时无法保存"; }
}

function publish() {
  return run(async () => {
    const valid = normalizeProfile(profile);
    if (!valid.ok) throw new Error(valid.error.message);
    if (crops) {
      const crop = selectedCrop.value;
      if (!crop || !range.value) throw new Error("请选择要报价的作物");
      const entered = String(price.value).trim();
      const quote = Number(entered);
      const { min, max } = range.value;
      if (!/^\d+$/.test(entered) || quote < min || quote > max) {
        throw new Error(`${crop.name}菜价应为 ${min}–${max} 之间的整数`);
      }
      const body = { profile: valid.value, entries: [{ cropId: crop.cropId, price: quote }] };
      try {
        remember((await publishCrops(body)).post);
      } catch (cause) {
        if (!replaceRequired(cause)) throw cause;
        const { confirm } = await uni.showModal({ title: "确认替换报价", content: cause.message, confirmText: "确认替换" });
        if (!confirm) return;
        remember((await publishCrops({ ...body, confirmReplace: true })).post);
      }
      price.value = "";
    } else {
      if (!selected.value.length) throw new Error("请至少添加一件商品");
      const { post } = await publishShop({ profile: valid.value, items: selected.value.map(itemId => ({ itemId, inside: Boolean(inside[itemId]) })) });
      remember(post);
      selected.value = [];
    }
    saveMarketProfile(valid.value);
    publishOpen.value = false;
    notice.value ||= "发布成功";
    await load(true);
  });
}

function replaceRequired(error: unknown): error is MarketApiError {
  return error instanceof MarketApiError && error.status === 409 && error.code === "REPLACE_CONFIRM";
}

function voted(kind: Reaction, postId: string, id: number) {
  return votes[kind].has(`${postId}:${id}`);
}

function react(kind: Reaction, row: MarketRow, id: number) {
  return run(async () => {
    const key = `${row.postId}:${id}`;
    const result = await reactToMarket(kind, row.postId, id, !votes[kind].has(key));
    if (result.active) votes[kind].add(key);
    else votes[kind].delete(key);
    row.entry[kind === "like" ? "likes" : "reports"] = result.count;
    saveActions(kind);
  });
}
</script>

<template>
    <view :data-market-page="channel">
      <header class="detail-sheet market-hero">
        <view class="section-head">
          <view class="section-title-group">
            <image class="official-star-bullet" :src="asset('official/star-brown.png')" mode="aspectFit" />
            <h1 class="section-title">{{ crops ? title : '格连商店' }}</h1>
            <text v-if="crops ? catalog : visibleShop" class="portal-count-pill">{{ crops ? groups.length : visibleShop?.page.matchedItems }} 项</text>
          </view>
          <view v-if="period" class="detail-text"
            :title="crops ? '每日 06:00、12:00、20:00 换价' : '每日 06:00 换新'">
            <text class="tag tag-blue">剩余{{ countdown }}后清空</text>
          </view>
          <view class="market-hero-actions">
            <!-- #ifdef H5 --><WikiLink v-if="!crops" class="btn-storybook" href="/shop/">商店图鉴</WikiLink><!-- #endif -->
            <button v-if="crops" class="btn btn-storybook" :disabled="busy" @click="refresh()">刷新</button>
            <!-- #ifdef H5 -->
            <button v-if="crops && catalog" class="btn btn-storybook" @click="shareAllCrops">分享今日菜价</button>
            <!-- #endif -->
            <button v-if="catalog" class="btn btn-storybook" :aria-pressed="personalOnly" @click="personalOnly = !personalOnly">
              {{ personalOnly ? '查看榜单' : crops ? '我的菜价' : '我的商品' }}
            </button>
            <button v-if="catalog" class="btn btn-storybook btn-storybook-yellow" @click="publishOpen = true">{{ crops ? '发布菜价' : '发布商品' }}</button>
            <!-- #ifndef H5 -->
            <WikiLink class="btn btn-sm" :href="crops ? '/mutual/shop/' : '/shop/'">{{ crops ? '互助商店' : '商店图鉴' }}</WikiLink>
            <!-- #endif -->
          </view>
        </view>
        <text v-if="notice" role="status">{{ notice }}</text>
        <view v-if="error && !publishOpen" class="wiki-row" role="alert">
          <text class="market-error">{{ error }}</text>
          <button v-if="!catalog" class="wiki-button" @click="refresh()">重试</button>
        </view>
      </header>
      <view v-if="catalog && personalOnly" class="detail-sheet wiki-stack">
        <picker v-if="remaining && personal.shops.length > 1"
          :range="personal.shops.map(row => [row.profile.nick, row.profile.starCode, row.profile.uid].filter(Boolean).join(' · '))"
          :value="account" @change="account = Number($event.detail.value)">
          <view class="wiki-button">选择发布账号 ▾</view>
        </picker>
        <template v-if="remaining && personal.shops[account]?.items.length">
          <text class="wiki-muted">{{ [personal.shops[account].profile.nick, personal.shops[account].profile.starCode, personal.shops[account].profile.uid].filter(Boolean).join(' · ') }}</text>
          <view v-for="item in personal.shops[account].items" :key="item.itemId" class="wiki-row">
            <image v-if="item.icon" :src="asset(item.icon)" class="thumb-sm" mode="aspectFit" lazy-load />
            <text>{{ item.name }}</text>
            <text class="wiki-tag">{{ crops ? item.price + ' 碎钱' : item.inside ? '店内' : '店外' }}</text>
          </view>
          <!-- #ifdef H5 -->
          <button v-if="crops" class="btn btn-storybook" @click="shareMarket('我的菜价', personal.shops[account].items.map(item => `${item.name} · ${item.price} 碎钱`))">分享我的菜价</button>
          <!-- #endif -->
        </template>
        <text v-else class="wiki-muted">本周期暂无个人发布记录</text>
      </view>
      <section v-if="catalog && !personalOnly" class="wiki-section" :aria-label="crops ? '菜价榜单' : '在售榜单'">
        <!-- #ifdef H5 -->
        <div v-if="!crops" class="toolbar filter-panel market-filters">
          <div class="filter-search-row">
            <div class="filter-search-box"><input class="input-box" v-model="keyword" type="search" aria-label="搜索上架商品"
              placeholder="搜索物品、发布人、ID 或拼音首字母…" @input="seed = undefined" />
              <button v-if="keyword" type="button" class="filter-clear-btn" @click="clearShopSearch">清除</button>
            </div>
            <div class="filter-quick-tools">
              <button type="button" class="filter-collapse-btn" :aria-expanded="showFilters" @click="showFilters = !showFilters">{{ showFilters ? '收起筛选 ▴' : '展开筛选 ▾' }}</button>
              <button v-if="shelf || keyword" type="button" class="filter-reset-btn" @click="clearShopSearch(); shelf = ''">重置筛选</button>
            </div>
          </div>
          <div v-show="showFilters" class="filter-collapsible" data-ready>
            <div class="filter-panel-rows"><div class="filter-group-row"><span class="filter-group-label">货架</span>
              <div class="filter-group-pills" role="group" aria-label="按货架筛选">
                <button v-for="option in ['', ...shelves]" :key="option" type="button" class="filter-pill" :class="{ active: shelf === option }"
                  :aria-pressed="shelf === option" @click="shelf = option">{{ option || '全部' }}</button>
              </div>
            </div></div>
          </div>
        </div>
        <details v-if="!crops" class="staples-drawer shop-seed-checklist" aria-label="今日已购种子">
          <summary class="staples-head"><img class="official-star-bullet" :src="asset('official/star-brown.png')" alt="" />
            <strong>今日已购种子</strong><span class="staples-toggle-hint">展开/收起 ▾</span></summary>
          <div class="shop-seed-body">
            <section v-for="group in seedGroups.filter(group => group.items.length)" :key="group.label">
              <h3>{{ group.label }}</h3>
              <div class="shop-seed-row">
                <div v-for="item in group.items" :key="item.itemId" class="shop-seed-card">
                  <button type="button" class="shop-seed-filter" :aria-pressed="seed === item.itemId" @click="selectSeed(item.itemId, item.name)">
                    <img v-if="item.icon" :src="asset(item.icon)" alt="" loading="lazy" /><span>{{ item.name }}</span>
                  </button>
                  <button type="button" class="entry-icon-btn is-collect" :aria-label="'标记已购：' + item.name"
                    :disabled="!period" :aria-pressed="bought.includes(item.itemId)" @click="markBought(item.itemId)"><WikiIcon name="check" /></button>
                </div>
              </div>
            </section>
          </div>
        </details>
        <!-- #endif -->
        <view v-if="!crops || groups.length || keyword || filterIndex" class="market-toolbar">
          <!-- #ifdef H5 --><template v-if="crops"><!-- #endif -->
          <input class="market-input market-search" v-model="keyword" type="text" :aria-label="crops ? '搜索菜价' : '搜索上架商品'"
            :placeholder="crops ? '搜索作物名或发布人' : '搜索商品名、ID 或发布人'" @input="seed = undefined" />
          <picker v-if="crops" :range="filters" :value="filterIndex" @change="filterIndex = Number($event.detail.value)">
            <view class="wiki-button chip">{{ filters[filterIndex] }} ▾</view>
          </picker>
          <FilterPicker v-else v-model="shelf" label="货架" :options="shelves" />
          <!-- #ifdef H5 --></template><!-- #endif -->
        </view>
        <view v-if="!crops && !visibleShop && !error" class="detail-sheet market-empty" role="status">正在加载商品…</view>
        <view v-else-if="!groups.length && (crops || visibleShop)" class="detail-sheet market-empty" role="status">
          <p class="detail-text" style="margin:0">{{ keyword || filterIndex || shelf ? '没有符合筛选条件的发布' : crops ? '本时段还没有谷民分享菜价，欢迎发布你的报价。' : '今天还没有谷民分享上架商品，欢迎发布你家商店的货架。' }}</p>
        </view>
        <view class="grid compact-grid market-listings">
          <article v-for="group in groups" :key="group.id" class="card market-listing"
            :class="crops ? 'market-listing-crops' : 'market-listing-shop'">
            <view class="card-head">
              <view v-if="group.icon" class="thumb-box thumb-sm"><image class="market-item-icon" :src="asset(group.icon)" mode="aspectFit" /></view>
              <view class="card-title-text">
                <strong class="card-title">{{ group.name }}</strong>
                <view class="card-meta"><text v-for="tab in group.tabs" :key="tab" class="tag tag-blue">{{ tab }}</text></view>
              </view>
              <!-- #ifdef H5 -->
              <button type="button" class="btn btn-storybook btn-sm" :aria-label="'分享' + group.name"
                @click="shareMarket(group.name, group.rows.slice(0, 3).map(quoteLine))">分享</button>
              <!-- #endif -->
            </view>
            <view class="market-list-body"><view class="market-list-viewport">
            <view v-for="row in group.rows" :key="row.postId" class="wiki-list-row market-list-row">
              <view class="wiki-grow">
                <text v-if="crops" class="wiki-bold market-price">{{ row.price }}</text>
                <text v-else class="tag tag-blue">{{ row.inside ? "店内" : "店外" }}</text>
                <text>{{ row.profile.nick || '神秘谷民' }}</text>
                <view class="wiki-muted">
                  <text v-if="row.profile.starCode" selectable>星空码 {{ row.profile.starCode }} </text>
                  <text v-if="row.profile.uid" selectable>UID {{ row.profile.uid }}</text>
                </view>
              </view>
              <view class="wiki-row">
                <button class="wiki-button" :disabled="busy" :aria-pressed="voted('like', row.postId, group.id)"
                  @click="react('like', row, group.id)">{{ voted('like', row.postId, group.id) ? '撤销点赞' : '点赞' }} {{ row.entry.likes }}</button>
                <button class="wiki-button" :disabled="busy" :aria-pressed="voted('report', row.postId, group.id)"
                  @click="react('report', row, group.id)">{{ voted('report', row.postId, group.id) ? '撤销举报' : '举报' }} {{ row.entry.reports }}</button>
              </view>
            </view>
            </view></view>
          </article>
        </view>
        <view v-if="hasMore" class="market-more">
          <button class="wiki-button" :disabled="busy" @click="loadMore">{{ busy ? '加载中…' : '加载更多' }}</button>
        </view>
      </section>

      <view v-if="publishOpen" class="wiki-modal-backdrop" @click.self="publishOpen = false">
        <view class="wiki-modal market-dialog journal-panel" role="dialog" aria-modal="true" aria-label="发布互助信息"
          tabindex="-1" @keydown.esc="publishOpen = false">
          <view class="journal-panel-header">
            <view class="journal-panel-title-row">
              <image class="official-star-bullet" :src="asset('official/star-brown.png')" mode="aspectFit" />
              <text class="wiki-heading">{{ crops ? '发布我的菜价' : '发布商品' }}</text>
            </view>
            <button class="icon-btn" aria-label="关闭" @click="publishOpen = false">✕</button>
          </view>
          <view class="market-dialog-body wiki-stack">
            <view class="market-profile">
              <view class="market-field">
                <text class="market-field-label">昵称（选填）</text>
                <input v-model="profile.nick" class="wiki-input market-input" aria-label="昵称" />
              </view>
              <view class="market-field">
                <text class="market-field-label">星空码</text>
                <input v-model="profile.starCode" class="wiki-input market-input" :maxlength="LIMITS.starCodeMax" aria-label="星空码" />
              </view>
              <view class="market-field">
                <text class="market-field-label">UID</text>
                <input v-model="profile.uid" class="wiki-input market-input" :maxlength="LIMITS.uidMax" type="number" aria-label="UID" />
              </view>
            </view>
            <text class="wiki-muted">星空码和 UID 至少填写一项。</text>
            <template v-if="crops">
            <picker :range="cropNames" :value="Math.max(0, cropIndex)" @change="cropIndex = Number($event.detail.value)">
              <view class="wiki-button">{{ selectedCrop?.name ?? '选择作物' }} ▾</view>
            </picker>
            <input v-model="price" class="wiki-input" type="number" aria-label="报价"
              :placeholder="range ? `报价 ${range.min}–${range.max}` : '输入报价'" />
          </template>
          <template v-else>
            <input v-model="itemSearch" class="wiki-input" placeholder="搜索商品名或货架" @input="itemLimit = itemPageSize" />
            <view class="wiki-row">
              <text class="wiki-muted wiki-grow">已选 {{ selected.length }} / {{ LIMITS.shopItemsMax }}</text>
              <button v-if="selected.length" class="wiki-button" @click="selected = []">清空选择</button>
            </view>
            <scroll-view scroll-y class="market-items">
              <view v-for="item in shopMatches.slice(0, itemLimit)" :key="item.itemId" class="wiki-list-row">
                <view class="wiki-grow">
                  <text>{{ item.name }}</text><view class="wiki-muted">{{ item.tabs.join(' · ') }}</view>
                </view>
                <button v-if="selected.includes(item.itemId)" class="wiki-button" :aria-pressed="Boolean(inside[item.itemId])"
                  @click="inside[item.itemId] = !inside[item.itemId]">{{ inside[item.itemId] ? '店内' : '店外' }}</button>
                <button class="wiki-button" :aria-pressed="selected.includes(item.itemId)"
                  @click="toggleItem(item.itemId)">{{ selected.includes(item.itemId) ? '已选' : '选择' }}</button>
              </view>
              <text v-if="!shopMatches.length" class="wiki-muted">未找到商品</text>
              <button v-if="shopMatches.length > itemLimit" class="wiki-button" @click="itemLimit += itemPageSize">更多商品</button>
            </scroll-view>
          </template>
            <view class="market-actions">
              <button class="btn btn-primary btn-sm" :disabled="busy" @click="publish">提交发布</button>
              <text v-if="error" class="market-error" role="alert">{{ error }}</text>
            </view>
          </view>
        </view>
      </view>
    </view>
</template>

<style scoped>
.market-hero { padding: 6px clamp(10px, 2vw, 18px); margin-bottom: 0; }
.market-hero .section-head {
  display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 3px 12px; margin: 0;
}
.market-hero .section-title-group { gap: 3px 7px; }
.market-hero .detail-text { margin: 0; font-size: 13px; line-height: 1.35; }
.market-hero-actions, .market-toolbar, .market-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.market-hero-actions { grid-column: 3; }
.market-hero-actions .btn-storybook { height: 32px; padding-inline: 10px; white-space: nowrap; }
.market-hero ~ .wiki-section { margin-top: 10px; }
.market-empty { padding: 26px; text-align: center; }
.market-toolbar { margin-bottom: 10px; }
.market-toolbar .market-search { flex: 1 1 185px; max-width: 360px; border-radius: 999px; background: var(--paper-soft); }
.market-listings { grid-template-columns: repeat(auto-fill, minmax(min(100%, 398px), 1fr)); align-items: start; }
.market-more { display: flex; justify-content: center; margin-top: 12px; }
.market-item-icon { width: 100%; height: 100%; }
.market-list-viewport { max-height: 190px; overflow-y: auto; }
.market-price { margin-right: 8px; color: var(--blue-ink); }
.market-list-row { flex-wrap: wrap; }
.market-list-row:nth-child(odd) { background: var(--paper-soft); }
.market-list-row { padding: 5px 8px; border-radius: 8px; }
.market-dialog { max-width: 34rem; }
.market-dialog-body { margin-top: 14px; }
.market-profile { display: flex; flex-wrap: wrap; gap: 10px; }
.market-field { display: flex; flex-direction: column; gap: 5px; flex: 1 1 120px; min-width: 0; }
.market-field-label { font-size: 12px; font-weight: 800; color: var(--ink-2); }
.market-items { height: 36vh; }
.market-error { color: var(--coral-ink); font-weight: 700; }
@media (max-width: 760px) {
  .market-hero .section-head { grid-template-columns: minmax(0, 1fr) auto; }
  .market-hero .section-title-group { grid-column: 1 / -1; }
  .market-hero .detail-text { grid-area: 2 / 1; }
  .market-hero-actions { grid-area: 2 / 2; }
  .market-hero-actions .btn-storybook { padding-inline: 7px; font-size: 12px; }
}
@media (max-width: 520px) {
  .market-hero .detail-text { grid-area: 2 / 1 / 3 / -1; }
  .market-hero-actions { grid-area: 3 / 1 / 4 / -1; justify-content: flex-end; }
}
/* #ifdef H5 */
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
  .shop-seed-group h3 { margin: 0 0 6px; font-size: .95rem; }
  .shop-seed-row {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 184px), 1fr));
    gap: 8px;
  }
  .shop-seed-flowers { container-type: inline-size; }
  .shop-seed-flower-groups {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px 16px;
  }
  .shop-seed-flower-row {
    position: relative;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 154px), 1fr));
    align-content: start;
    gap: 6px;
  }
  @container (min-width: 700px) {
    .shop-seed-flower-groups { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .shop-seed-flower-row:nth-child(even)::before {
      content: "";
      position: absolute;
      inset-block: 0;
      inset-inline-start: -8px;
      border-inline-start: 1px solid var(--line-soft);
    }
  }
  @container (width < 700px) {
    .shop-seed-flower-row + .shop-seed-flower-row::before {
      content: "";
      position: absolute;
      inset-inline: 0;
      inset-block-start: -6px;
      border-block-start: 1px solid var(--line-soft);
    }
  }
  .shop-seed-card {
    display: flex;
    align-items: center;
    min-width: 0;
    padding: 2px 4px;
    border: 1px solid var(--line-soft);
    border-radius: 10px;
    background: var(--paper-card);
  }
  .shop-seed-card:has([data-seed-filter][aria-pressed="true"]) { border-color: var(--yellow-hover); background: var(--yellow-soft); }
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
  .shop-seed-filter:is(:hover, :focus-visible) span { text-decoration: underline; }
  .shop-seed-filter img { width: 22px; height: 22px; object-fit: contain; flex: none; }
  .shop-seed-card .entry-icon-btn { width: 28px; height: 28px; min-width: 28px; padding: 0; flex: none; cursor: pointer; }

@media (max-width: 460px) { .market-filters .filter-search-row { flex-wrap: wrap; } }
.market-toolbar:empty { display: none; }
/* #endif */
</style>
