<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { catalogPageHref, catalogPageSize, catalogPageRows, type CatalogPage } from "../../../../../src/lib/catalog-page";
import { buildFilterRows, type PillData } from "../../../../../src/lib/filter-options";
import SearchField from "../../components/SearchField.vue";
import WikiPager from "../../components/WikiPager.vue";
import WikiLink from "../../components/WikiLink.vue";
import CreatureActions from "./CreatureActions.vue";
import WikiShell from "../../components/WikiShell.vue";
import {
  creatureListTags, creatureQuality, filterCreatures,
  sortCreatures, type Creature, type CreatureSort,
} from "../../shared/creatures";
import CatalogCard from "../../components/CatalogCard.vue";
import { loadVersionedData } from "../../shared/data";
import { filterPillActive, filterPillLabel, filterPillValue } from "../../shared/filters";
import { gameClock } from "../../shared/home";
import { isCollected } from "../../shared/journal";
import { creatureDetailUrl, pageOptions } from "../../shared/routes";

const creatures = ref<Creature[]>([]);
const loading = ref(true);
const error = ref(false);
const keyword = ref("");
const draft = ref("");
const nowOnly = ref(false);
const picks = reactive<Record<string, string>>({});
const filtersOpen = ref(false);
const page = ref<CatalogPage>(1);
const routePage = (number: number) => catalogPageHref("creatures", number);
const filtered = computed(() => Boolean(keyword.value.trim() || nowOnly.value || Object.values(picks).some(Boolean)));
watch([keyword, nowOnly, picks], () => { if (page.value !== "all") page.value = 1; }, { flush: "sync" });
const collected = (id: number) => isCollected("creatures", id);
const rows = computed(() => buildFilterRows("creatures", creatures.value.map(animal => ({
  category: animal.cat, quality: creatureQuality(animal.codexStarScores)?.label, region: animal.region,
  time: animal.time, weather: animal.weather, season: animal.season,
}))));
const weather = computed(() => rows.value.find(row => row.outside));
const scoped = computed(() => creatures.value.filter(animal => animal.inHomepageCodex));
const marked = computed(() => scoped.value.filter(({ id }) => collected(id)).length);
const visible = computed(() => {
  const clock = gameClock(new Date());
  const candidates = nowOnly.value ? creatures.value.filter(animal => !collected(animal.id)
    && (!animal.time || /全天|任意/.test(animal.time) || animal.time.includes(clock.period))
    && (!animal.season || /全年|任意/.test(animal.season) || animal.season.includes(clock.season))) : creatures.value;
  const matching = filterCreatures(candidates, { ...picks, keyword: keyword.value }, collected);
  const [field, direction] = (picks.sort ?? "").split(":");
  return field ? sortCreatures(matching, field as CreatureSort, direction === "desc" ? "desc" : "asc", collected) : matching;
});

const pages = computed(() => Math.ceil(visible.value.length / catalogPageSize));

function toggleNow() {
  nowOnly.value = !nowOnly.value;
  if (nowOnly.value && picks.collect === "done") picks.collect = "";
}

function selectFilter(key: string, pill: PillData) {
  picks[key] = filterPillValue(pill, picks[key]);
  if (key === "collect" && picks.collect === "done") nowOnly.value = false;
}

function resetFilters() {
  draft.value = keyword.value = "";
  nowOnly.value = false;
  for (const dim of Object.keys(picks)) delete picks[dim];
}

async function load() {
  loading.value = true;
  error.value = false;
  await loadVersionedData<Creature[]>("creatures").then(result => { creatures.value = result; }, () => { error.value = true; });
  loading.value = false;
}

onLoad(options => {
  const query = pageOptions(options);
  filtersOpen.value = uni.getSystemInfoSync().windowWidth > 760;
  draft.value = keyword.value = query.q ?? "";
  page.value = query.page === "all" ? "all" : Number(query.page) || 1;
  nowOnly.value = query.now === "1";
  load();
});
</script>

<template>
  <WikiShell active="/creatures/" codex>
  <view class="creature-page">
    <h1 class="creature-title sr-only">动物图鉴</h1>
    <text v-if="!loading && !error" class="sr-only">已收集 {{ marked }} / {{ scoped.length }}</text>
    <view class="toolbar filter-panel">
      <view class="filter-search-row">
        <SearchField v-model="draft" class="filter-search-box" label="搜索动物"
          placeholder="搜索名称、英文名、ID 或图鉴编号" clearable :active="Boolean(keyword)" @submit="keyword = $event" />
        <view class="filter-quick-tools">
          <button type="button" class="filter-now-btn" :class="{ active: nowOnly }" :aria-pressed="nowOnly" @click="toggleNow">⚡ 此刻可抓</button>
          <button type="button" class="filter-collapse-btn" :aria-expanded="filtersOpen"
            @click="filtersOpen = !filtersOpen">{{ filtersOpen ? "收起筛选 ▴" : "展开筛选 ▾" }}</button>
          <button v-if="filtered" type="button" class="filter-reset-btn" @click="resetFilters">重置筛选</button>
          <text v-if="!loading && !error" class="count-badge">共 {{ visible.length }} / {{ creatures.length }}</text>
        </view>
      </view>
      <view v-if="weather" class="filter-group-row">
        <text class="filter-group-label">{{ weather.label }}</text>
        <view class="filter-group-pills">
          <button v-for="pill in weather.pills" :key="pill.val" type="button" class="filter-pill"
            :class="{ active: filterPillActive(pill, picks.weather) }" :aria-pressed="filterPillActive(pill, picks.weather)"
            @click="selectFilter('weather', pill)">{{ pill.label }}</button>
        </view>
      </view>
      <view v-if="filtersOpen" class="filter-collapsible" data-ready>
        <view class="filter-panel-rows">
          <view v-for="row in rows.filter(row => !row.outside)" :key="row.dim" class="filter-group-row"
            :class="{ 'filter-sort-row': row.dim === 'sort' }">
            <text class="filter-group-label">{{ row.label }}</text>
            <view class="filter-group-pills" :class="{ 'is-many': row.many }" role="group" :aria-label="row.aria">
              <button v-for="pill in row.pills" :key="pill.val" type="button" class="filter-pill"
                :class="{ active: filterPillActive(pill, picks[row.dim]) }" :aria-pressed="filterPillActive(pill, picks[row.dim])"
                @click="selectFilter(row.dim, pill)"><i v-if="pill.dot" class="tier-dot" :class="pill.dot" />{{ filterPillLabel(pill, picks[row.dim]) }}</button>
            </view>
          </view>
        </view>
      </view>
      <WikiPager v-if="page !== 'all'" :page="page" :pages="pages" :total="visible.length" :href="filtered ? undefined : routePage"
        top @change="page = $event" />
    </view>

    <view v-if="loading" class="status">正在读取动物图鉴…</view>
    <view v-else-if="error" class="status">
      <text>动物数据加载失败</text>
      <button size="mini" @click="load">重试</button>
    </view>
    <view v-else-if="!visible.length" class="status">没有符合条件的动物</view>
    <view class="grid compact-grid">
      <CatalogCard v-for="animal in catalogPageRows(visible, page)" :key="animal.id" :name="animal.name" :icon="animal.icon"
        :tier="creatureQuality(animal.codexStarScores)?.tier" :tier-label="animal.cat" :href="creatureDetailUrl(animal.id)">
        <template #sub>
          <text v-for="tag in creatureListTags(animal)" :key="tag" class="tag tag-xs tag-blue">{{ tag }}</text>
        </template>
        <template #head-right><CreatureActions inline :id="animal.id" :scores="animal.codexStarScores?.totals" :outside-codex="!animal.inHomepageCodex" /></template>
        <p v-if="animal.desc" class="card-desc">{{ animal.desc }}</p>
      </CatalogCard>
    </view>
    <WikiPager v-if="page !== 'all'" :page="page" :pages="pages" :total="visible.length"
      :href="filtered ? undefined : routePage" @change="page = $event" />
    <WikiLink v-if="!loading && !error && (page === 'all' || pages > 1)" class="filter-quick-link catalog-all-link"
      :href="catalogPageHref('creatures', page === 'all' ? 1 : 'all')">{{ page === 'all' ? '返回分页' : '查看全部' }}</WikiLink>
  </view>
  </WikiShell>
</template>

<style scoped>
.status { margin: 12px 0; color: var(--ink-muted); }
.status button { margin-left: 8px; }
.catalog-all-link { margin-top: 8px; }
</style>
