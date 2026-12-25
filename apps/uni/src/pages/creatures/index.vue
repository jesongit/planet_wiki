<script setup lang="ts">
import { useCatalogFeed } from "../../shared/catalog-batch";
import WikiButton from "../../components/WikiButton.vue";
import { computed, reactive, shallowRef, ref, watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import CatalogRewards from '../../components/CatalogRewards.vue';
import ItemUsesButton from '../../components/ItemUsesButton.vue';
import ItemUsesDialog from '../../components/ItemUsesDialog.vue';
import { catalogPageHref, catalogPageSize, type CatalogPage } from "../../../../../src/lib/catalog-page";
import { buildFilterRows } from "../../../../../src/lib/filter-options";
import SearchField from "../../components/SearchField.vue";
import WikiPager from "../../components/WikiPager.vue";
import WikiLink from "../../components/WikiLink.vue";
import CreaturePortrait from "./CreaturePortrait.vue";
import CreatureActions from "./CreatureActions.vue";
import WikiShell from "../../components/WikiShell.vue";
import {
  creatureListTags, creatureQuality, filterCreatures,
  sortCreatures, type Creature, type CreatureSort,
} from "../../shared/creatures";
import CatalogCard from "../../components/CatalogCard.vue";
import { catalogError, loadListData } from "../../shared/data";
import FilterPills from "../../components/FilterPills.vue";
import { creatureLevel, isCollected } from "../../shared/journal";
import { creatureDetailUrl, pageOptions } from "../../shared/routes";

import CreatureDetail from './detail.vue';
import { useCatalogDialog } from '../../shared/catalog-dialog';
import { asset } from '../../shared/assets';

const { detailId, openDetail, closeDetail } = useCatalogDialog();
const creatures = shallowRef<Creature[]>([]);
const loading = ref(true);
const error = ref("");
const keyword = ref("");
const draft = ref("");
const legacyNow = ref(false);
const picks = reactive<Record<string, string>>({});
const filtersOpen = ref(false);
const useId = ref(0);
const collected = (id: number) => isCollected('creatures', id);
const page = ref<CatalogPage>(1);
const routePage = (number: number) => catalogPageHref("creatures", number);
const hasPicks = computed(() => Boolean(keyword.value.trim() || Object.values(picks).some(Boolean)));
const filtered = computed(() => hasPicks.value);
const resets = [keyword, computed(() => ({ ...picks }))];
watch(resets, () => { if (page.value !== 'all') page.value = 1; }, { flush: 'sync' });
const rows = computed(() => buildFilterRows('creatures', creatures.value.map(animal => ({
  category: animal.cat, quality: creatureQuality(animal.codexStarScores)?.label, region: animal.region,
  time: animal.time, weather: animal.weather, season: animal.season,
}))));
const scoped = computed(() => creatures.value.filter(animal => animal.inHomepageCodex));
const marked = computed(() => scoped.value.filter(({ id }) => collected(id)).length);
const visible = computed(() => {
  const matching = filterCreatures(creatures.value, { ...picks, keyword: keyword.value }, collected, creatureLevel);
  const [field, direction] = (picks.sort || '').split(':');
  return field ? sortCreatures(matching, field as CreatureSort, direction === 'desc' ? 'desc' : 'asc', collected) : matching;
});

const pages = computed(() => Math.ceil(visible.value.length / catalogPageSize));
watch(pages, count => {
  if (page.value !== "all" && creatures.value.length) page.value = Math.min(page.value, Math.max(1, count));
});
const { rendered, mobile } = useCatalogFeed('creatures', visible, page, catalogPageSize, resets);

function selectFilter(patch: Record<string, string>) {
  Object.assign(picks, patch);
  if ('collect' in patch) legacyNow.value = false;
}

function resetFilters() {
  draft.value = keyword.value = "";
  legacyNow.value = false;
  for (const dim of Object.keys(picks)) delete picks[dim];
}

async function load() {
  loading.value = true;
  error.value = "";
  await loadListData<Creature[]>("creatures").then(result => { creatures.value = result; }, reason => { error.value = catalogError(reason, "动物数据加载失败"); });
  loading.value = false;
}

onLoad(options => {
  const query = pageOptions(options);
  detailId.value = Number(query.id) || 0;
  filtersOpen.value = uni.getSystemInfoSync().windowWidth > 760;
  draft.value = keyword.value = query.q ?? "";
  // 旧换季链接的 now/missing 参数仍等价于筛未标记生物。
  legacyNow.value = query.now === '1';
  if (legacyNow.value || query.missing === '1') picks.collect = 'missing';
  page.value = query.page === "all" ? "all" : Number(query.page) || 1;
  load();
});

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

function shareOptions() {
  if (detailId.value > 0) {
    const animal = creatures.value.find(row => row.id === detailId.value);
    return { path: '/pages/creatures/index', title: animal ? animal.name + '捕捉攻略' : '动物详情',
      query: { id: detailId.value }, imageUrl: animal?.icon ? asset(animal.icon) : undefined };
  }
  const current = page.value;
  const includePage = current === "all" || (!filtered.value && Number.isSafeInteger(current) && current > 1);
  return {
    path: '/pages/creatures/index', title: '动物图鉴',
    query: { now: legacyNow.value ? 1 : undefined, missing: !legacyNow.value && picks.collect === 'missing' ? 1 : undefined, page: includePage ? current : undefined },
  };
}
onShareAppMessage(() => shareCard(shareOptions()));
onShareTimeline(() => shareTimeline(shareOptions()));
// #endif
</script>

<template>
  <WikiShell active="/creatures/" codex>
  <view class="creature-page">
    <h1 class="creature-title sr-only">动物图鉴</h1>
    <text v-if="!loading && !error" class="sr-only">已收集 {{ marked }} / {{ scoped.length }}</text>
    <view class="toolbar filter-panel catalog-filter-panel">
      <view class="filter-search-row" :class="{ 'has-query': draft.trim() || keyword }">
        <SearchField v-model="draft" class="filter-search-box" label="搜索动物"
          placeholder="搜索名称、英文名、ID 或图鉴编号" clearable :active="Boolean(keyword)" @submit="keyword = $event" />
        <view class="filter-quick-tools">
          <WikiButton type="button" class="filter-collapse-btn" :aria-expanded="filtersOpen"
            @click="filtersOpen = !filtersOpen">{{ filtersOpen ? "收起筛选 ▴" : "展开筛选 ▾" }}</WikiButton>
          <WikiButton v-if="hasPicks" type="button" class="filter-reset-btn" @click="resetFilters">重置筛选</WikiButton>
          <text v-if="!loading && !error" class="count-badge">共 {{ visible.length }} / {{ creatures.length }}</text>
        </view>
      </view>
      <view class="filter-group-pills">
        <WikiButton v-if="!filtersOpen" class="filter-pill" :class="{ active: picks.collect === 'missing' }" :aria-pressed="picks.collect === 'missing'" @click="selectFilter({ collect: picks.collect === 'missing' ? '' : 'missing' })">仅未标记</WikiButton>
      </view>
      <view v-if="legacyNow" class="radiant-hint">旧链接仅筛选未标记生物。</view>
      <view v-if="filtersOpen" class="filter-collapsible" data-ready>
        <view class="filter-panel-rows">
          <view v-for="row in rows" :key="row.dim" class="filter-group-row"
            :class="{ 'filter-sort-row': row.dim === 'sort' }">
            <text class="filter-group-label">{{ row.label }}</text>
            <FilterPills :row="row" :values="picks" @change="selectFilter" />
          </view>
        </view>
      </view>
      <WikiPager v-if="!mobile && page !== 'all'" :page="page" :pages="pages" :total="visible.length" :href="filtered ? undefined : routePage"
        top @change="page = $event" />
    </view>

    <CatalogRewards kind="creatures" />
    <view v-if="creatures.length" class="radiant-hint"><text class="radiant-spark">✦</text> 长按生物图标 3 秒标记焕彩，收藏积分按三星计算</view>
    <view v-if="loading" class="status">正在读取动物图鉴…</view>
    <view v-else-if="error" class="status">
      <text>{{ error }}</text>
      <WikiButton class="status-retry btn btn-sm" @click="load">重试</WikiButton>
    </view>
    <view v-else-if="!visible.length" class="status">没有符合条件的动物</view>
    <view class="grid compact-grid creature-list-grid">
      <CatalogCard v-for="animal in rendered" :key="animal.id" :name="animal.name" :icon="animal.icon"
        :tier="creatureQuality(animal.codexStarScores)?.tier" :tier-label="animal.cat" :href="creatureDetailUrl(animal.id)" inline-link @follow="openDetail(animal.id)">
        <template #portrait><CreaturePortrait @open="openDetail" :tier="creatureQuality(animal.codexStarScores)?.tier" :id="animal.id" :name="animal.name" :icon="animal.icon" /></template>
        <template #sub>
          <text v-for="tag in creatureListTags(animal)" :key="tag" class="tag tag-xs tag-blue">{{ tag }}</text>
        </template>
        <template #head-right>
          <CreatureActions :name="animal.name" inline :id="animal.id" :scores="animal.codexStarScores?.totals" :outside-codex="!animal.inHomepageCodex">
            <ItemUsesButton :id="animal.id" @open="useId = $event" />
          </CreatureActions>
        </template>
        <p v-if="animal.desc" class="card-desc">{{ animal.desc }}</p>
      </CatalogCard>
    </view>
    <WikiPager v-if="!mobile && page !== 'all'" :page="page" :pages="pages" :total="visible.length"
      :href="filtered ? undefined : routePage" @change="page = $event" />
    <template v-if="!mobile && !loading && !error && (page === 'all' || pages > 1)">
      <WikiButton v-if="filtered" class="filter-quick-link catalog-all-link" @click="page = page === 'all' ? 1 : 'all'">{{ page === 'all' ? '返回分页' : '查看全部' }}</WikiButton>
      <WikiLink v-else class="filter-quick-link catalog-all-link" :href="catalogPageHref('creatures', page === 'all' ? 1 : 'all')">{{ page === 'all' ? '返回分页' : '查看全部' }}</WikiLink>
    </template>
  </view>
  <CreatureDetail v-if="detailId" :key="detailId" :id="detailId" @open="openDetail" @close="closeDetail" />
  <ItemUsesDialog v-if="useId" :id="useId" @close="useId = 0" />
  </WikiShell>
</template>

<style scoped>
.radiant-hint { color: var(--ink-2); font-size: 12px; margin: 8px 2px; }
.radiant-spark { color: #a469ce; }
.status { margin: 12px 0; color: var(--ink-muted); }
.status-retry { margin-left: 8px; }
.catalog-all-link { margin-top: 8px; }
</style>
