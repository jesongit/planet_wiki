<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { islandResourceColors, islandResourceGroups, starseaMapPath } from "../../../../../src/lib/starsea-travel";
import IslandResourceTags from "../../components/IslandResourceTags.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
// #ifdef H5
import CatalogFilters from "../../components/CatalogFilters.vue";
// #endif
// #ifndef H5
import FilterPicker from "../../components/FilterPicker.vue";
import SearchField from "../../components/SearchField.vue";
import { names } from "../../../../../src/lib/filter-config";
// #endif
import { loadVersionedData } from "../../shared/data";
import { facetMatches } from "../../shared/filters";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";
import { islandSearch } from "../../shared/search";
import type { TravelData } from "../../shared/starsea";

const data = ref<TravelData>();
const keyword = ref("");
const draft = ref(keyword.value);
const anchor = ref("");
const error = ref(false);
const filters = ref<Record<string, string>>({});
const dimensions = ["starseaZone", "area", "islandType", "theme"] as const;
const rows = computed(() => data.value?.islands.map(island => {
  const facets = { starseaZone: island.zone ?? "未确认星域", area: island.region, islandType: island.islandType, theme: island.themeRaw };
  const resourceNames = islandResourceGroups.flatMap(([group]) => island.resources?.[group]?.map(item => item.name) ?? []);
  return { island, facets, resourceNames };
}) ?? []);
const cards = computed(() => rows.value.map(({ facets }) => facets));
const islands = computed(() => {
  const matches = islandSearch(keyword.value);
  return rows.value.filter(({ island, facets, resourceNames }) =>
    dimensions.every(dim => facetMatches(filters.value[dim], facets[dim]))
    && matches(island.id, island.name, island.nameEn, island.region, island.zone, island.islandType,
      island.themeRaw, ...resourceNames)).map(({ island }) => island);
});
// #ifndef H5
const showSeeds = ref(false);
const options = computed(() => Object.fromEntries(dimensions.map(dim =>
  [dim, [...new Set(cards.value.flatMap(card => card[dim]?.split("、") ?? []))]])));
const seeds = computed(() => {
  if (!showSeeds.value) return [];
  const visible = new Set(islands.value.map(island => island.id));
  const matches = islandSearch(keyword.value);
  return data.value?.seeds.filter(seed => visible.has(seed.islandId) && matches(undefined, seed.name, seed.island, seed.source)) ?? [];
});
function selectSeedIsland(id: number) {
  filters.value = {};
  draft.value = keyword.value = "";
  scrollToAnchor("island-" + id);
}
// #endif

onLoad(async options => {
  const page = pageOptions(options);
  anchor.value = page.anchor ?? "";
  draft.value = keyword.value = page.q ?? "";
  await loadVersionedData<TravelData>("starseaTravel").then(value => { data.value = value; }, () => { error.value = true; });
  if (anchor.value) scrollToAnchor(anchor.value);
});
</script>

<template>
  <WikiShell :active="starseaMapPath">
    <h1 class="sr-only">岛屿列表</h1>
    <!-- #ifdef H5 -->
    <CatalogFilters v-model:query="keyword" v-model:values="filters" kind="starsea-travel" :cards="cards"
      :total="cards.length" :shown="islands.length">
      <template #tools><WikiLink :href="starseaMapPath" class="filter-quick-link">星海地图</WikiLink></template>
    </CatalogFilters>
    <!-- #endif -->
    <!-- #ifndef H5 -->
    <view class="toolbar filter-panel">
      <view class="filter-search-row">
        <SearchField v-model="draft" class="filter-search-box" label="搜索岛屿名称、编号或资源" @submit="keyword = $event" />
        <text class="count-badge">共 {{ islands.length }} / {{ cards.length }}</text>
      </view>
      <view class="wiki-row">
        <WikiLink :href="starseaMapPath" class="filter-quick-link">星海地图</WikiLink>
        <FilterPicker v-for="dim in dimensions" :key="dim" :model-value="filters[dim] || ''" :label="names[dim]"
          :options="options[dim]" @update:model-value="filters[dim] = $event" />
        <button class="wiki-button" :aria-expanded="showSeeds" @click="showSeeds = !showSeeds">种子清单</button>
      </view>
    </view>
    <!-- #endif -->
    <text v-if="!data" class="wiki-muted">{{ error ? "旅行数据加载失败" : "正在读取旅行数据…" }}</text>
    <template v-else>
      <view class="travel-legend" role="group" aria-label="资源标签颜色说明">
        <text class="tag tag-xs travel-specialty">特产</text>
        <text v-for="[group, label] in islandResourceGroups" :key="group" class="tag tag-xs"
          :class="'tag-' + islandResourceColors[group]">{{ label }}</text>
      </view>
      <!-- #ifdef H5 -->
      <div class="travel-table-scroll" tabindex="0" role="region" aria-label="岛屿资源表">
        <table class="travel-table" aria-label="岛屿资源">
          <thead><tr>
            <th scope="col">岛屿</th><th scope="col">区域 / 星域</th><th scope="col">类型 / 主题</th>
            <th v-for="[group, label] in islandResourceGroups" :key="group" scope="col">{{ label }}</th>
          </tr></thead>
          <tbody>
            <tr v-for="island in islands" :id="'island-' + island.id" :key="island.id">
              <th scope="row">{{ island.name }}</th>
              <td>
                {{ island.region }}
                <small v-if="island.zone" class="travel-secondary">
                  <WikiLink v-if="island.mapped" :href="starseaMapPath + '#island-' + island.id">{{ island.zone }}</WikiLink>
                  <template v-else>{{ island.zone }}</template>
                </small>
              </td>
              <td>
                {{ island.islandType || island.themeRaw || "—" }}
                <small v-if="island.islandType && island.themeRaw && island.themeRaw !== island.islandType" class="travel-secondary">{{ island.themeRaw }}</small>
              </td>
              <td v-for="[group, label] in islandResourceGroups" :key="group">
                <span v-if="group === 'abundanceChest' && island.resources?.[group]?.length" class="sr-only">{{ label }}</span>
                <IslandResourceTags :group="group" :items="island.resources?.[group]" :theme="island.themeRaw" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <!-- #endif -->
      <!-- #ifndef H5 -->
      <view v-if="showSeeds" class="detail-sheet wiki-stack">
        <text class="wiki-heading">种子清单</text>
        <view v-for="(seed, index) in seeds" :key="index" class="wiki-row">
          <WikiLink :href="seed.href" class="tag tag-green">{{ seed.name }}{{ seed.quantity === undefined ? "" : " ×" + seed.quantity }}</WikiLink>
          <button class="wiki-button" @click="selectSeedIsland(seed.islandId)">{{ seed.island }}</button>
          <text class="wiki-muted">{{ seed.source }}</text>
        </view>
      </view>
      <view v-for="island in islands" :id="'island-' + island.id" :key="island.id" class="detail-sheet wiki-stack">
        <view class="wiki-row">
          <text class="wiki-heading">{{ island.name }}</text>
          <text class="wiki-muted">{{ island.region }}</text>
          <WikiLink v-if="island.zone" :href="island.mapped ? starseaMapPath + '#island-' + island.id : undefined"
            class="tag tag-xs tag-blue">{{ island.zone }}</WikiLink>
          <text v-if="island.islandType" class="tag tag-xs tag-purple">{{ island.islandType }}</text>
          <text v-if="island.themeRaw && island.themeRaw !== island.islandType" class="tag tag-xs tag-blue">{{ island.themeRaw }}</text>
        </view>
        <view v-for="[group, label] in islandResourceGroups" :key="group" class="wiki-row">
          <text class="wiki-bold">{{ label }}</text>
          <IslandResourceTags :group="group" :items="island.resources?.[group]" :theme="island.themeRaw" />
        </view>
      </view>
      <!-- #endif -->
      <p class="travel-note">丰饶宝箱的岛屿对应关系及「每箱仅能开启一次」来自阿城整理的参考图，奖励数量来自客户端配置。</p>
    </template>
  </WikiShell>
</template>

<style scoped>
.travel-legend { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 6px; margin-bottom: 8px; }
.travel-note { margin: 8px 0 0; font-size: .83rem; }
.travel-specialty.tag { background: #a63812; color: #fff8ef; font-weight: 800; }
:global([data-theme="night"]) .travel-specialty.tag { background: #ffad70; color: #451c0d; }
/* #ifdef H5 */
.travel-table-scroll { min-width: 0; overflow-x: auto; border: 1px solid var(--line-soft); border-radius: 12px; }
.travel-table { width: 100%; min-width: 760px; border-collapse: separate; border-spacing: 0; color: var(--ink); font-size: .83rem; }
.travel-table tr { scroll-margin-top: 24px; }
.travel-table th, .travel-table td { padding: 8px 10px; text-align: left; vertical-align: top; border-bottom: 1px solid var(--line-soft); line-height: 1.6; }
.travel-table thead th { background: var(--paper-warm); white-space: nowrap; }
.travel-table tbody tr { background: var(--paper-card); }
.travel-table tbody tr:nth-child(even) { background: var(--paper-soft); }
.travel-table tbody tr:target { background: var(--yellow-soft); }
.travel-table th:first-child { position: sticky; left: 0; background: inherit; white-space: nowrap; }
.travel-table thead th:first-child { background: var(--paper-warm); }
.travel-table tbody th, .travel-table tbody td:nth-child(2), .travel-table tbody td:nth-child(3) { white-space: nowrap; }
.travel-secondary { display: block; color: var(--ink-muted); }
/* #endif */
</style>
