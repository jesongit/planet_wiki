<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { islandResourceGroups, type IslandResource, type IslandResources, type StarseaMap } from "../../../../../src/lib/starsea-travel";
import FilterPicker from "../../components/FilterPicker.vue";
// #ifdef H5
import CatalogFilters from "../../components/CatalogFilters.vue";
// #endif
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";
import { loadVersionedData } from "../../shared/data";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";
import { facetMatches } from "../../shared/filters";
import { matchesTerms, searchTerms } from "../../shared/search";

interface TravelData {
  seeds: (IslandResource & { islandId: number; island: string; source: string })[];
  islands: { id: number; name: string; nameEn: string; region: string; themeRaw?: string; resources?: IslandResources }[];
  maps: { name: string; background: NonNullable<StarseaMap["background"]>; points: { id: number; name: string; icon: string; x: number; y: number }[] }[];
}
const data = ref<TravelData>();
const keyword = ref("");
const region = ref("");
const theme = ref("");
const filters = ref<Record<string, string>>({});
const showMaps = ref(false);
const showSeeds = ref(false);
const resourceColors = { flowers: "pink", plants: "green", creatures: "blue", other: "purple", abundanceChest: "gold" };
const seeds = computed(() => {
  const terms = searchTerms(keyword.value);
  const visible = new Set(islands.value.map(island => island.id));
  return data.value?.seeds.filter(seed => visible.has(seed.islandId) && matchesTerms(terms, seed.name, seed.island, seed.source)) ?? [];
});
const error = ref(false);
const regions = computed(() => [...new Set(data.value?.islands.map(island => island.region))]);
const themes = computed(() => [...new Set(data.value?.islands.flatMap(island => island.themeRaw || []))]);
const displayRegion = (region: string) => region === "NPC" ? "友邻相关" : region;
const cards = computed(() => data.value?.islands.map(island => ({ area: displayRegion(island.region), theme: island.themeRaw })) ?? []);
const islands = computed(() => {
  const terms = searchTerms(keyword.value);
  return data.value?.islands.filter(island => (!region.value || island.region === region.value)
    && (!theme.value || island.themeRaw === theme.value)
    && facetMatches(filters.value.area, displayRegion(island.region))
    && facetMatches(filters.value.theme, island.themeRaw)
    && matchesTerms(terms, island.id, island.name, island.nameEn, island.region, island.themeRaw,
      ...islandResourceGroups.flatMap(([key]) => island.resources?.[key]?.map(item => item.name) ?? []))) ?? [];
});
function selectIsland(id: number) {
  region.value = theme.value = keyword.value = "";
  filters.value = {};
  scrollToAnchor("island-" + id);
}
onLoad(async options => {
  const { q, anchor } = pageOptions(options);
  keyword.value = q ?? "";
  await loadVersionedData<TravelData>("starseaTravel").then(value => { data.value = value; }, () => { error.value = true; });
  if (anchor) scrollToAnchor(anchor);
});
</script>

<template>
  <WikiShell active="/starsea-travel/">
      <h1 class="sr-only">星海旅行</h1>
      <!-- #ifdef H5 -->
      <CatalogFilters v-model:query="keyword" v-model:values="filters" kind="starsea-travel" :cards="cards"
        :total="cards.length" :shown="islands.length" />
      <!-- #endif -->
      <!-- #ifndef H5 -->
      <view class="toolbar filter-panel">
        <view class="filter-search-row">
          <view class="filter-search-box"><input v-model="keyword" class="input-box" placeholder="搜索岛名或资源，如种子" /></view>
          <text v-if="data" class="count-badge">共 {{ islands.length }} 座</text>
        </view>
        <view class="wiki-row">
          <FilterPicker v-model="region" label="区域" :options="regions" />
          <FilterPicker v-model="theme" label="主题" :options="themes" />
          <button class="wiki-button" :aria-expanded="showSeeds" @click="showSeeds = !showSeeds">种子清单</button>
        </view>
      </view>
      <!-- #endif -->
      <text v-if="!data" class="wiki-muted">{{ error ? "旅行数据加载失败" : "正在读取旅行数据…" }}</text>
      <template v-else>
        <!-- #ifdef H5 -->
        <details v-if="data.maps.length" class="staples-drawer travel-map" aria-label="星海地图">
          <summary class="staples-head"><img class="official-star-bullet" :src="asset('official/star-brown.png')" alt="" />
            <strong>星海地图</strong><span class="staples-toggle-hint">展开/收起 ▾</span>
          </summary>
          <div class="travel-map-body">
            <div v-for="map in data.maps" :key="map.name" class="travel-map-region" role="group" :aria-label="map.name">
              <img class="travel-map-background" :src="asset(map.background.src)" :width="map.background.width"
                :height="map.background.height" alt="" loading="lazy" />
              <span class="travel-map-region-name">{{ map.name }}</span>
              <WikiLink v-for="pin in map.points" :key="pin.id" class="travel-pin" :href="'/starsea-travel/?q=' + encodeURIComponent(pin.name) + '#island-' + pin.id"
                :style="{ left: pin.x * 100 + '%', top: pin.y * 100 + '%' }">
                <img :src="asset(pin.icon)" width="42" height="42" alt="" loading="lazy" /><span>{{ pin.name }}</span>
              </WikiLink>
            </div>
          </div>
        </details>
        <!-- #endif -->
        <!-- #ifndef H5 -->
        <view class="staples-drawer">
          <button type="button" class="staples-head" :aria-expanded="showMaps" @click="showMaps = !showMaps">
            星海地图 <text class="staples-toggle-hint">{{ showMaps ? "收起" : "展开" }} ▾</text>
          </button>
          <view v-if="showMaps" class="travel-map-body">
          <view v-for="map in data.maps" :key="map.name">
            <text class="wiki-heading">{{ map.name }}</text>
            <view class="travel-map" :style="{ paddingBottom: map.background.height / map.background.width * 100 + '%' }">
              <image class="travel-background" :src="asset(map.background.src)" mode="scaleToFill" lazy-load />
              <button v-for="pin in map.points" :key="pin.id" class="travel-pin" :aria-label="pin.name"
                :title="pin.name" :style="{ left: pin.x * 100 + '%', top: pin.y * 100 + '%' }" @click="selectIsland(pin.id)">
                <image class="travel-pin-icon" :src="asset(pin.icon)" mode="aspectFit" />
              </button>
            </view>
          </view>
          </view>
        </view>
        <view v-if="showSeeds" class="detail-sheet wiki-stack">
          <text class="wiki-heading">种子清单</text>
          <view v-for="(seed, i) in seeds" :key="i" class="wiki-row">
            <WikiLink :href="seed.href" class="wiki-link">{{ seed.name }}{{ seed.quantity === undefined ? '' : ' ×' + seed.quantity }}</WikiLink>
            <button class="wiki-button" @click="selectIsland(seed.islandId)">{{ seed.island }}</button>
            <text class="wiki-muted">{{ seed.source }}</text>
          </view>
        </view>
        <!-- #endif -->
        <!-- #ifdef H5 -->
        <view class="travel-legend" role="group" aria-label="资源标签颜色说明">
          <span class="tag tag-xs travel-specialty">特产</span>
          <text v-for="[key, label] in islandResourceGroups" :key="key" class="tag tag-xs" :class="'tag-' + resourceColors[key]">{{ label }}</text>
        </view>
        <div class="travel-table-scroll" tabindex="0" role="region" aria-label="岛屿资源表">
          <table class="travel-table" aria-label="岛屿资源">
            <thead><tr>
              <th scope="col">岛屿</th><th scope="col">区域</th><th scope="col">主题</th>
              <th v-for="[key, label] in islandResourceGroups" :key="key" scope="col">{{ label }}</th>
            </tr></thead>
            <tbody>
              <tr v-for="island in islands" :id="'island-' + island.id" :key="island.id">
                <th scope="row">{{ island.name }}</th><td>{{ displayRegion(island.region) }}</td><td>{{ island.themeRaw || "—" }}</td>
                <td v-for="[key] in islandResourceGroups" :key="key">
                  <view v-if="island.resources?.[key]?.length" class="travel-resources">
                    <WikiLink v-for="(item, index) in island.resources[key]" :key="index" :href="item.href" :title="item.detail"
                      class="tag tag-xs" :class="key === 'plants' && island.themeRaw && item.name.includes(island.themeRaw.replace(/^覆雪\./, ''))
                        ? 'travel-specialty' : 'tag-' + resourceColors[key]">{{ item.name }}{{ item.quantity === undefined ? "" : " ×" + item.quantity }}</WikiLink>
                  </view>
                  <text v-else>—</text>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="travel-note travel-chest-note">丰饶宝箱的岛屿对应关系及「每箱仅能开启一次」来自阿城整理的参考图，奖励数量来自客户端配置。</p>
        <!-- #endif -->
        <!-- #ifndef H5 -->
        <view v-for="island in islands" :id="'island-' + island.id" :key="island.id" class="detail-sheet wiki-stack">
          <view class="wiki-row">
            <text class="wiki-heading">{{ island.name }}</text>
            <text class="wiki-muted">{{ [island.region, island.themeRaw].filter(Boolean).join(' · ') }}</text>
          </view>
          <view v-for="[key, label] in islandResourceGroups" :key="key" class="wiki-row">
            <text class="wiki-bold">{{ label }}</text>
            <WikiLink v-for="(item, i) in island.resources?.[key]" :key="i" :href="item.href" class="tag tag-blue" :title="item.detail">
              {{ item.name }}{{ item.quantity === undefined ? '' : ' ×' + item.quantity }}
            </WikiLink>
            <text v-if="!island.resources?.[key]?.length" class="wiki-muted">—</text>
          </view>
        </view>
        <!-- #endif -->
      </template>
  </WikiShell>
</template>

<style scoped>
.travel-map { position: relative; width: 100%; height: 0; overflow: hidden; }
.travel-background { position: absolute; inset: 0; width: 100%; height: 100%; }
.travel-pin { position: absolute; transform: translate(-50%, -50%); margin: 0; padding: 0; line-height: 1; background: transparent; }
.travel-pin-icon { display: block; width: clamp(20px, 4vw, 42px); height: clamp(20px, 4vw, 42px); }
.travel-pin::after { border: 0; }
.travel-map-body { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: 10px; padding: 0 12px 12px; }
/* #ifdef H5 */
.travel-map { width: auto; height: auto; overflow: visible; margin: 0 0 16px; }
.travel-map-region { position: relative; min-width: 0; overflow: hidden; border-radius: 12px; background: #15233d; }
.travel-map-background { display: block; width: 100%; height: auto; }
.travel-map-region-name { position: absolute; inset: 7px auto auto 10px; color: #fff4d0; font-size: clamp(.88rem, 1.6vw, 1.23rem); font-weight: 900; text-shadow: 0 1px 4px #10182a; }
.travel-pin { --icon-size: clamp(28px, 3.2vw, 45px); display: grid; place-items: center; width: var(--icon-size); height: var(--icon-size); color: #fcdf9a; text-decoration: none; }
.travel-pin img { display: block; width: 100%; height: 100%; filter: drop-shadow(0 1px 2px #10182a); }
.travel-pin span { position: absolute; top: calc(100% + 2px); font-size: clamp(.68rem, 1.1vw, .9rem); font-weight: 800; white-space: nowrap; text-shadow: 0 1px 3px #10182a, 0 1px 5px #10182a; }
.travel-pin:is(:hover, :focus-visible) { z-index: 1; color: #fff3ce; }
.travel-pin:is(:hover, :focus-visible) img { filter: drop-shadow(0 0 3px #ffe296) drop-shadow(0 0 6px #f8ca69cc); }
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
.travel-resources, .travel-legend { display: flex; flex-wrap: wrap; gap: 4px; }
.travel-resources .tag { white-space: nowrap; text-decoration: none; }
.travel-resources a:is(:hover, :focus-visible) { text-decoration: underline; }
.travel-legend { justify-content: flex-end; align-items: center; gap: 6px; margin-bottom: 8px; }
.travel-note { margin: 0 0 8px; font-size: .83rem; }
.travel-chest-note { margin: 8px 0 0; }
.travel-specialty.tag { background: #a63812; color: #fff8ef; font-weight: 800; }
:global([data-theme="night"]) .travel-specialty.tag { background: #ffad70; color: #451c0d; }
@media (max-width: 760px) { .travel-map-body { grid-template-columns: minmax(0, 1fr); } }
/* #endif */
</style>
