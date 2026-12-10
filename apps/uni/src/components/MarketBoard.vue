<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from "vue";
import type { CropPost, MarketCatalog, MarketChannel, PeriodInfo, Publisher, ShopPost } from "../../../../functions/_lib/types.ts";
import { identityKey } from "../../../../functions/_lib/merge";
import { LIMITS, normalizeProfile } from "../../../../functions/_lib/validate.ts";
import { asset } from "../shared/assets";
import { fetchJson } from "../shared/http";
import { marketList, marketState, MarketApiError, publishCrops, publishShop, reactToMarket } from "../shared/market-api";
import { readMarketProfile, readPersonalMarket, saveMarketProfile, savePersonalMarket, type PersonalMarketItem } from "../shared/market-profile";
import { matchesTerms, searchTerms } from "../shared/search";
import WikiLink from "./WikiLink.vue";

const props = defineProps<{ channel: MarketChannel }>();
const crops = props.channel === "crops";
const title = crops ? "今日菜价" : "格连商店互助";
const profile = reactive(readMarketProfile());
const catalog = ref<MarketCatalog>();
const posts = ref<(CropPost | ShopPost)[]>([]);
const period = ref<PeriodInfo>();
const now = ref(Date.now());
let clockOffset = 0;
let refreshedPeriod = "";
let timer: ReturnType<typeof setInterval>;
const busy = ref(false);
const error = ref("");
const notice = ref("");
const publishOpen = ref(false);
const keyword = ref("");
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
const shopOptions = computed(() => catalog.value?.shop.items ?? []);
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

const groups = computed(() => {
  const catalogItems = crops ? cropOptions.value.map(crop => ({ id: crop.cropId, name: crop.name, tabs: [] as string[], icon: crop.icon }))
    : shopOptions.value.map(item => ({ id: item.itemId, name: item.name, tabs: item.tabs, icon: item.icon }));
  const terms = searchTerms(keyword.value);
  const byItem = new Map(catalogItems.map(item => [item.id, { ...item, rows: [] as MarketRow[] }]));
  for (const post of posts.value) {
    const entries = "entries" in post ? post.entries : post.items;
    for (const entry of entries) {
      const id = "cropId" in entry ? entry.cropId : entry.itemId;
      const group = byItem.get(id);
      if (!group || (filterIndex.value > 0 && id !== cropOptions.value[filterIndex.value - 1].cropId)) continue;
      if (!matchesTerms(terms, group.name, ...group.tabs, id, post.profile.nick, post.profile.starCode, post.profile.uid)) continue;
      group.rows.push({ postId: post.id, profile: post.profile, entry, price: "price" in entry ? entry.price : 0, inside: "inside" in entry && entry.inside });
    }
  }
  return [...byItem.values()].filter(group => group.rows.length).map(group => {
    group.rows.sort((a, b) => b.price - a.price || b.entry.likes - a.entry.likes ||
      a.entry.reports - b.entry.reports || b.entry.updatedAt - a.entry.updatedAt);
    return group;
  });
});
type MarketRow = {
  postId: string;
  profile: Publisher;
  entry: { likes: number; reports: number; updatedAt: number };
  price: number;
  inside?: boolean;
};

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

async function load(fresh = false) {
  const [directory, state, list] = await Promise.all([
    catalog.value ?? fetchJson<MarketCatalog>("/data/market/catalog.json"), marketState(), marketList(props.channel, fresh),
  ]);
  catalog.value = directory;
  const current = crops ? state.crop : state.shop;
  period.value = current.period === list.period ? current : { period: list.period, resetAt: list.resetAt };
  clockOffset = Date.parse(list.now) - Date.now();
  now.value = Date.now() + clockOffset;
  posts.value = list.posts;
  if (personal.value.period !== list.period) {
    personal.value = readPersonalMarket(props.channel, list.period);
    account.value = 0;
  }
}

function refresh(fresh = true) {
  return run(() => load(fresh));
}

onMounted(() => {
  void refresh(false);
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
  const catalogShop = new Map(shopOptions.value.map(row => [row.itemId, row]));
  const published: PersonalMarketItem[] = "entries" in post ? post.entries.map(({ cropId, updatedAt, price }) => ({
    itemId: cropId, updatedAt, price, name: catalogCrops.get(cropId)?.name ?? String(cropId), icon: catalogCrops.get(cropId)?.icon,
  })) : post.items.map(({ itemId, updatedAt, inside }) => ({
    itemId, updatedAt, inside, name: catalogShop.get(itemId)?.name ?? String(itemId), icon: catalogShop.get(itemId)?.icon,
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
            <h1 class="section-title">{{ title }}</h1>
            <text v-if="catalog" class="tag tag-gold">{{ groups.length }} 项</text>
          </view>
          <view v-if="period" class="detail-text"
            :title="crops ? '每日 06:00、12:00、20:00 换价' : '每日 06:00 换新'">
            <text class="tag tag-blue">剩余{{ countdown }}后清空</text>
          </view>
          <view class="market-hero-actions">
            <button class="btn btn-storybook" :disabled="busy" @click="refresh()">刷新</button>
            <button v-if="catalog" class="btn btn-storybook" :aria-pressed="personalOnly" @click="personalOnly = !personalOnly">
              {{ personalOnly ? '查看榜单' : crops ? '我的报价' : '我的上架' }}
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
        </template>
        <text v-else class="wiki-muted">本周期暂无个人发布记录</text>
      </view>
      <section v-if="catalog && !personalOnly" class="wiki-section" :aria-label="crops ? '菜价榜单' : '在售榜单'">
        <view v-if="!crops || groups.length || keyword || filterIndex" class="market-toolbar">
          <input class="market-input market-search" v-model="keyword" type="text" :aria-label="crops ? '搜索菜价' : '搜索上架商品'"
            :placeholder="crops ? '搜索作物名或发布人' : '搜索商品名、货架或发布人'" />
          <picker v-if="crops" :range="filters" :value="filterIndex" @change="filterIndex = Number($event.detail.value)">
            <view class="wiki-button chip">{{ filters[filterIndex] }} ▾</view>
          </picker>
        </view>
        <view v-if="!groups.length" class="detail-sheet market-empty" role="status">
          {{ keyword || filterIndex ? '没有符合筛选条件的发布' : crops ? '本时段还没有谷民分享菜价，欢迎发布你的报价。' : '本周期暂无发布' }}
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
</style>
