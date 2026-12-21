<script setup lang="ts">
import { useCatalogFeed } from "../../shared/catalog-batch";
import WikiButton from "../../components/WikiButton.vue";
import { computed, reactive, shallowRef, ref, watch } from "vue";
import { onLoad, onShow, onHide, onUnload } from "@dcloudio/uni-app";
import { activeSeason, seasonCountdown, seasonFacets, seasonList, seasonName, seasonOptions, seasonQuery, seasons, type SeasonData } from '../../shared/catalog-season';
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
import { catalogError, loadListData, loadVersionedData } from "../../shared/data";
import FilterPills from "../../components/FilterPills.vue";
import { isCollected } from "../../shared/journal";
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
const ecology = shallowRef<SeasonData>();
const seasonError = ref('');
const seasonKey = ref('');
const includeS1 = ref(false);
const now = ref(Date.now());
const current = computed(() => activeSeason(ecology.value?.calendar ?? [], now.value));
const season = computed(() => seasonName(seasonKey.value, current.value));
const next = computed(() => seasons[(seasons.indexOf(season.value) + 1) % seasons.length]);
const collected = (id: number) => isCollected('creatures', id);
const seasonRows = computed(() => ecology.value && season.value
  ? seasonList(ecology.value, season.value, includeS1.value, collected) : []);
const seasonal = computed(() => new Map(seasonRows.value.map(row => [row.id, row])));
const leaving = computed(() => seasonRows.value.filter(row => row.leaving));
const urgent = computed(() => leaving.value.filter(row => row.missing).length);
const missing = computed(() => seasonRows.value.filter(row => row.missing).length);
let reading = false;
async function loadSeason() {
  if (reading || ecology.value) return;
  reading = true;
  seasonError.value = '';
  try { ecology.value = await loadVersionedData<SeasonData>('fieldSeason'); }
  catch (reason) { seasonError.value = catalogError(reason, '换季清单读取失败'); }
  finally { reading = false; }
}
function chooseSeason(key: string) {
  legacyNow.value = false;
  if (key && !seasonKey.value) {
    filtersOpen.value = false;
    // 旧限制行允许同时勾选已标记和未标记，等价于不限制。
    if (picks.collect?.includes('、')) picks.collect = '';
  }
  picks.season = '';
  seasonKey.value = key;
  if (key) {
    tick();
    void loadSeason();
  } else {
    stop();
    includeS1.value = false;
    picks.leaving = '';
  }
}
let timer: ReturnType<typeof setTimeout>;
function stop() { clearTimeout(timer); }
function tick() {
  stop();
  if (!seasonKey.value) return;
  now.value = Date.now();
  timer = setTimeout(tick, 60000 - now.value % 60000);
}
onShow(tick);
onHide(stop);
onUnload(stop);
const page = ref<CatalogPage>(1);
const routePage = (number: number) => catalogPageHref("creatures", number);
const hasPicks = computed(() => Boolean(keyword.value.trim() || includeS1.value || Object.values(picks).some(Boolean)));
const filtered = computed(() => Boolean(seasonKey.value || hasPicks.value));
const resets = [keyword, seasonKey, season, includeS1, computed(() => ({ ...picks }))];
watch(resets, () => { if (page.value !== 'all') page.value = 1; }, { flush: 'sync' });
const rows = computed(() => {
  const result = buildFilterRows('creatures', creatures.value.map(animal => ({
    category: animal.cat, quality: creatureQuality(animal.codexStarScores)?.label, region: animal.region,
    time: animal.time, weather: animal.weather, season: animal.season,
  })));
  if (seasonKey.value) {
    const limits = result.find(row => row.dim === 'limits');
    if (limits) limits.pills = limits.pills.filter(pill => pill.filterKey !== 'season' && pill.filterKey !== 'collect');
  }
  return result;
});
const scoped = computed(() => creatures.value.filter(animal => animal.inHomepageCodex));
const marked = computed(() => scoped.value.filter(({ id }) => collected(id)).length);
const visible = computed(() => {
  const source = seasonKey.value ? creatures.value.filter(row => {
    const entry = seasonal.value.get(row.id);
    return entry && (!picks.leaving || entry.leaving);
  }) : creatures.value;
  const facets = seasonKey.value ? seasonFacets(picks) : picks;
  const matching = filterCreatures(source, { ...facets, keyword: keyword.value }, collected);
  const [field, direction] = (picks.sort || (seasonKey.value ? 'id:asc' : '')).split(':');
  return field ? sortCreatures(matching, field as CreatureSort, direction === 'desc' ? 'desc' : 'asc', collected) : matching;
});

const pages = computed(() => Math.ceil(visible.value.length / catalogPageSize));
watch(pages, count => {
  if (page.value !== "all" && creatures.value.length) page.value = Math.min(page.value, Math.max(1, count));
});
const { rendered, mobile } = useCatalogFeed('creatures', visible, page, catalogPageSize, resets);
const seasonPending = computed(() => !!seasonKey.value && !season.value);
const leavingIds = computed(() => new Set(leaving.value.map(row => row.id)));

function selectFilter(patch: Record<string, string>) {
  Object.assign(picks, patch);
  if ('collect' in patch || patch.leaving) legacyNow.value = false;
}

function resetFilters() {
  draft.value = keyword.value = "";
  legacyNow.value = false;
  includeS1.value = false;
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
  const optionsForSeason = seasonQuery(query);
  legacyNow.value = query.now === '1' && !optionsForSeason.season;
  if (legacyNow.value || optionsForSeason.missing === '1') picks.collect = 'missing';
  if (optionsForSeason.season) {
    filtersOpen.value = false;
    includeS1.value = optionsForSeason.s1 === '1';
    if (optionsForSeason.leaving === '1') picks.leaving = '1';
    chooseSeason(optionsForSeason.season);
  }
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
    path: '/pages/creatures/index', title: seasonKey.value ? '生物图鉴 · 换季清单' : '动物图鉴',
    query: { season: seasonKey.value || undefined, s1: seasonKey.value ? Number(includeS1.value) : undefined,
      now: legacyNow.value ? 1 : undefined, leaving: picks.leaving || undefined,
      missing: !legacyNow.value && picks.collect === 'missing' ? 1 : undefined, page: includePage ? current : undefined },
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
          <text v-if="!loading && !error && !seasonPending" class="count-badge">共 {{ visible.length }} / {{ seasonKey ? seasonRows.length : creatures.length }}</text>
        </view>
      </view>
      <view class="filter-group-pills">
        <WikiButton class="filter-quick-link" :aria-expanded="!!seasonKey" @click="chooseSeason(seasonKey ? '' : 'current')">{{ seasonKey ? '退出换季' : '换季清单' }}</WikiButton>
        <WikiButton v-if="!filtersOpen || seasonKey" class="filter-pill" :class="{ active: picks.collect === 'missing' }" :aria-pressed="picks.collect === 'missing'" @click="selectFilter({ collect: picks.collect === 'missing' ? '' : 'missing' })">仅未标记</WikiButton>
        <WikiButton v-if="seasonKey && (filtersOpen || picks.collect === 'done')" class="filter-pill" :class="{ active: picks.collect === 'done' }" :aria-pressed="picks.collect === 'done'" @click="selectFilter({ collect: picks.collect === 'done' ? '' : 'done' })">仅已标记</WikiButton>
      </view>
      <view v-if="seasonKey" class="season-panel">
        <view class="filter-group-pills" role="group" aria-label="换季清单">
          <WikiButton v-for="option in seasonOptions" :key="option.key" class="filter-pill" :class="{ active: seasonKey === option.key }" :aria-pressed="seasonKey === option.key" @click="chooseSeason(option.key)">{{ option.label }}</WikiButton>
        </view>
        <view v-if="seasonError" role="alert">{{ seasonError }} <WikiButton class="filter-quick-link" @click="loadSeason">重试</WikiButton></view>
        <text v-else-if="!ecology" role="status">正在读取换季清单…</text>
        <text v-else-if="!season">当前时间超出已知生态日历，请手选季节查看。</text>
        <template v-else>
          <view class="season-stats"><strong>{{ season }} → {{ next }}</strong><text v-if="seasonKey === 'current' && current">剩余 {{ seasonCountdown(current.endExclusive, now) }} · 北京时间 {{ current.endExclusive.slice(0, 16).replace('T', ' ') }} 结束</text></view>
          <text>{{ includeS1 ? '含活动星屿' : '常规' }} {{ seasonRows.length }} 种 · 未标记 {{ missing }} · 换季离开 {{ leaving.length }} · 离开且未标记 {{ urgent }}</text>
          <view class="filter-group-pills">
            <WikiButton class="filter-pill" :class="{ active: picks.leaving }" :aria-pressed="!!picks.leaving" @click="selectFilter({ leaving: picks.leaving ? '' : '1' })">仅换季离开</WikiButton>
            <WikiButton class="filter-pill" :class="{ active: includeS1 }" :aria-pressed="includeS1" @click="includeS1 = !includeS1">含沐雪季星屿</WikiButton>
          </view>
          <text v-if="includeS1">{{ ecology.s1Note }}</text>
          <text v-if="filtersOpen">白天和夜晚包含全天生物，雨天、雪天只列限定生物。请按游戏内情况选择。</text>
        </template>
      </view>
      <view v-if="legacyNow" class="radiant-hint">旧链接仅筛选未标记生物，尚未限定季节和时段。</view>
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
    <view v-else-if="!seasonPending && !visible.length" class="status">没有符合条件的动物</view>
    <view class="grid compact-grid creature-list-grid">
      <CatalogCard v-for="animal in rendered" :key="animal.id" :name="animal.name" :icon="animal.icon"
        :tier="creatureQuality(animal.codexStarScores)?.tier" :tier-label="animal.cat" :href="creatureDetailUrl(animal.id)" inline-link @follow="openDetail(animal.id)">
        <template #portrait><CreaturePortrait @open="openDetail" :tier="creatureQuality(animal.codexStarScores)?.tier" :id="animal.id" :name="animal.name" :icon="animal.icon" /></template>
        <template #sub>
          <text v-for="tag in creatureListTags(animal)" :key="tag" class="tag tag-xs tag-blue">{{ tag }}</text>
          <text v-if="seasonKey && leavingIds.has(animal.id)" class="tag tag-xs tag-coral">进入{{ next }}后离开</text>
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
    <template v-if="!mobile && !loading && !error && !seasonPending && (page === 'all' || pages > 1)">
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
.season-panel { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; font-size: 12px; color: var(--ink-2); }
.season-stats { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; }
.season-stats strong { color: var(--ink); font-size: 14px; }
.radiant-spark { color: #a469ce; }
.status { margin: 12px 0; color: var(--ink-muted); }
.status-retry { margin-left: 8px; }
.catalog-all-link { margin-top: 8px; }
</style>
