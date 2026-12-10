<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import type { ConsignmentItem, ConsignmentStars } from "../../../../src/lib/consignment";
import { normalizeProfile } from "../../../../functions/_lib/validate";
import { loadVersionedData } from "../shared/data";
import { consignmentGroupKey, consignmentIndex, consignmentQuotes, markConsignmentSoldOut, publishConsignments,
  MarketApiError, type ConsignmentGroup, type ConsignmentListing } from "../shared/market-api";
import { readMarketProfile, saveMarketProfile } from "../shared/market-profile";
import { matchesTerms, searchTerms } from "../shared/search";
import CatalogCard from "./CatalogCard.vue";
import FilterPicker from "./FilterPicker.vue";
import WikiLink from "./WikiLink.vue";
import WikiPager from "./WikiPager.vue";

const items = ref<readonly ConsignmentItem[]>([]);
const groups = ref<ConsignmentGroup[]>([]);
const offers = ref<Record<string, { listings: ConsignmentListing[]; nextCursor: string | null }>>({});
const period = ref("");
const resetAt = ref("");
const error = ref("");
const busy = ref(false);
const keyword = ref("");
const category = ref("作物果实");
const refreshCount = ref(0);
const page = ref(1);
const size = 12;
const editor = ref(false);
const itemQuery = ref("");
const item = ref<ConsignmentItem>();
const profile = reactive(readMarketProfile());
const form = reactive({ quantityMin: "1", quantityMax: "", priceMin: "", priceMax: "",
  stars: null as ConsignmentStars | null, size: "", shiny: false, xianyuPrice: "", xianyuUrl: "" });
const index = computed(() => new Map(items.value.map(row => [row.id, row])));
const categories = computed(() => [...new Set(items.value.map(row => row.category))]);
const results = computed(() => {
  const terms = searchTerms(keyword.value);
  return groups.value.flatMap(group => {
    const row = index.value.get(group.itemId);
    return row && (!category.value || row.category === category.value) && matchesTerms(terms, row.name, row.id)
      ? [{ ...group, row, key: consignmentGroupKey(group) }] : [];
  });
});
const visible = computed(() => results.value.slice((page.value - 1) * size, page.value * size));
const choices = computed(() => {
  const terms = searchTerms(itemQuery.value);
  return items.value.filter(row => row.category !== "创想卡" && row.category !== "新春福袋用" &&
    matchesTerms(terms, row.name, row.id)).slice(0, 50);
});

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

watch([keyword, category], () => { page.value = 1; }, { flush: "sync" });
watch([() => visible.value.map(row => row.key).join(","), refreshCount], async ([key]) => {
  const missing = key ? key.split(",").filter(entry => !offers.value[entry]) : [];
  if (missing.length) {
    await quotes(missing).catch(cause => { error.value = cause.message; });
  }
});
onMounted(() => run(async () => {
  const [catalog] = await Promise.all([loadVersionedData<{ items: ConsignmentItem[] }>("consignmentCatalog"), load()]);
  items.value = catalog.items;
}));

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
      size: form.size ? Number(form.size) : null, sizeTag: null, shiny: form.shiny,
      xianyuPrice: form.xianyuPrice ? Number(form.xianyuPrice) : null, xianyuUrl: form.xianyuUrl.trim() || null,
    }] });
    saveMarketProfile(valid.value);
    editor.value = false;
    item.value = undefined;
    await load();
  });
}

async function soldOut(listing: ConsignmentListing) {
  const { confirm } = await uni.showModal({ title: "标记售罄", content: "确认这条寄售已售罄？" });
  if (!confirm) return;
  await run(async () => {
    await markConsignmentSoldOut(listing.id, listing.period);
    await refresh();
  });
}
</script>

<template>
  <view class="wiki-stack">
    <view class="detail-sheet wiki-stack">
      <text class="wiki-heading">物品寄售</text>
      <text v-if="resetAt" class="wiki-muted">寄售每日 06:00 刷新</text>
      <view class="wiki-row">
        <button class="wiki-button" :disabled="busy || !period" @click="editor = !editor">{{ editor ? '关闭发布表单' : '发布寄售' }}</button>
        <button class="wiki-button" :disabled="busy" @click="run(load)">刷新</button>
      </view>
      <text v-if="error" role="alert">{{ error }}</text>
    </view>
    <view v-if="editor" class="detail-sheet wiki-stack">
      <view class="wiki-row">
        <input v-model="profile.nick" class="wiki-input" placeholder="昵称（选填）" />
        <input v-model="profile.starCode" class="wiki-input" placeholder="星空码" />
        <input v-model="profile.uid" class="wiki-input" type="number" placeholder="UID" />
      </view>
      <input v-model="itemQuery" class="wiki-input" placeholder="按名称或编号查找发布物品" />
      <picker :range="choices.map(row => row.name + ' #' + row.id)" @change="select(choices[Number($event.detail.value)])">
        <view class="wiki-button">{{ item?.name ?? (choices.length ? '选择寄售物品' : '未找到物品') }} ▾</view>
      </picker>
      <template v-if="item">
        <text class="wiki-muted">参考价 {{ item.basePrice }} · 数量上限 {{ item.quantityMax }}</text>
        <view class="wiki-row">
          <input v-model="form.quantityMin" class="wiki-input" type="number" placeholder="最少数量" />
          <input v-model="form.quantityMax" class="wiki-input" type="number" placeholder="最多数量（选填）" />
          <input v-model="form.priceMin" class="wiki-input" type="number" placeholder="最低单价" />
          <input v-model="form.priceMax" class="wiki-input" type="number" placeholder="最高单价（选填）" />
        </view>
        <view class="wiki-row">
          <picker v-if="item.stars.length" :range="item.stars.map(star => star + ' 星')" :value="item.stars.indexOf(form.stars!)"
            @change="form.stars = item!.stars[Number($event.detail.value)]">
            <view class="wiki-button">{{ form.stars }} 星 ▾</view>
          </picker>
          <input v-if="item.size" v-model="form.size" class="wiki-input" type="digit" :placeholder="item.size.min + '–' + item.size.max + ' ' + item.size.unit + '（选填）'" />
          <button v-if="item.shiny" class="wiki-button" :class="{ 'wiki-button-active': form.shiny }" @click="form.shiny = !form.shiny">异色</button>
        </view>
        <view class="wiki-row">
          <input v-model="form.xianyuPrice" class="wiki-input" type="digit" placeholder="闲鱼价（选填）" />
          <input v-model="form.xianyuUrl" class="wiki-input" placeholder="闲鱼分享链接（选填）" />
        </view>
        <button class="wiki-button wiki-button-active" :disabled="busy" @click="publish">确认发布</button>
      </template>
    </view>
    <view class="filter-bar wiki-row">
      <input v-model="keyword" class="wiki-input" placeholder="搜索在售物品" />
      <FilterPicker v-model="category" label="分类" :options="categories" />
    </view>
    <text v-if="!results.length" class="wiki-muted">{{ busy ? '正在读取寄售…' : '当前没有匹配的寄售' }}</text>
    <view class="grid compact-grid">
      <CatalogCard v-for="group in visible" :key="group.key" :name="group.row.name" :icon="group.row.icon ?? undefined"
        :tags="[group.row.category, group.sizeTag === 'min' ? '最小' : group.sizeTag === 'max' ? '最大' : '', group.shiny ? '异色' : ''].filter(Boolean)">
        <text class="wiki-muted">{{ group.count }} 条报价</text>
        <view v-for="listing in offers[group.key]?.listings" :key="listing.id" class="wiki-spec wiki-stack">
          <text>{{ listing.entry.priceMin }}{{ listing.entry.priceMax !== listing.entry.priceMin ? '–' + listing.entry.priceMax : '' }} 碎钱 ·
            {{ listing.entry.quantityMin }}{{ listing.entry.quantityMax !== listing.entry.quantityMin ? '–' + listing.entry.quantityMax : '' }} 件
            {{ listing.entry.stars ? ' · ' + listing.entry.stars + ' 星' : '' }}
            {{ listing.entry.size === null ? '' : ' · ' + listing.entry.size + ' ' + (group.row.size?.unit ?? '') }}
          </text>
          <text selectable>{{ listing.profile.nick }} · {{ listing.profile.starCode }} · UID {{ listing.profile.uid }}</text>
          <WikiLink v-if="listing.entry.xianyuUrl" :href="listing.entry.xianyuUrl" class="wiki-link">
            闲鱼{{ listing.entry.xianyuPrice ? ' ¥' + listing.entry.xianyuPrice : '' }}
          </WikiLink>
          <button class="wiki-button" :disabled="busy" @click="soldOut(listing)">标记售罄</button>
        </view>
        <button v-if="offers[group.key]?.nextCursor" class="wiki-button" :disabled="busy"
          @click="run(() => quotes([group.key], offers[group.key].nextCursor))">更多报价</button>
      </CatalogCard>
    </view>
    <WikiPager :page="page" :pages="Math.ceil(results.length / size)" @change="page = $event" />
  </view>
</template>
