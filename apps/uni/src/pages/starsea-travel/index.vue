<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { islandResourceGroups, type IslandResource, type IslandResources, type StarseaMap } from "../../../../../src/lib/starsea-travel";
import FilterPicker from "../../components/FilterPicker.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";
import { loadVersionedData } from "../../shared/data";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";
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
const islands = computed(() => {
  const terms = searchTerms(keyword.value);
  return data.value?.islands.filter(island => (!region.value || island.region === region.value)
    && (!theme.value || island.themeRaw === theme.value)
    && matchesTerms(terms, island.id, island.name, island.nameEn, island.region, island.themeRaw,
      ...islandResourceGroups.flatMap(([key]) => island.resources?.[key]?.map(item => item.name) ?? []))) ?? [];
});
function selectIsland(id: number) {
  region.value = theme.value = keyword.value = "";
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
    <view class="wiki-stack">
      <h1 class="sr-only">星海旅行</h1>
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
      <text v-if="!data" class="wiki-muted">{{ error ? "旅行数据加载失败" : "正在读取旅行数据…" }}</text>
      <template v-else>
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
        <!-- #ifdef H5 -->
        <view class="travel-legend">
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
                <th scope="row">{{ island.name }}</th><td>{{ island.region === "NPC" ? "友邻相关" : island.region }}</td><td>{{ island.themeRaw || "—" }}</td>
                <td v-for="[key] in islandResourceGroups" :key="key">
                  <view v-if="island.resources?.[key]?.length" class="travel-resources">
                    <WikiLink v-for="(item, index) in island.resources[key]" :key="index" :href="item.href" :title="item.detail"
                      class="tag tag-xs" :class="'tag-' + resourceColors[key]">{{ item.name }}{{ item.quantity === undefined ? "" : " ×" + item.quantity }}</WikiLink>
                  </view>
                  <text v-else>—</text>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="travel-note">丰饶宝箱每箱可开启一次，奖励数量来自客户端配置。</p>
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
    </view>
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
.travel-table-scroll { min-width: 0; overflow-x: auto; border: 1px solid var(--line-soft); border-radius: 12px; }
.travel-table { width: 100%; min-width: 760px; border-collapse: separate; border-spacing: 0; color: var(--ink); font-size: .83rem; }
.travel-table tr { scroll-margin-top: 72px; }
.travel-table th, .travel-table td { padding: 8px 10px; text-align: left; vertical-align: top; border-bottom: 1px solid var(--line-soft); line-height: 1.6; }
.travel-table thead th { background: var(--paper-warm); white-space: nowrap; }
.travel-table tbody tr { background: var(--paper-card); }
.travel-table tbody tr:nth-child(even) { background: var(--paper-soft); }
.travel-table th:first-child { position: sticky; left: 0; background: inherit; white-space: nowrap; }
.travel-table thead th:first-child { background: var(--paper-warm); }
.travel-resources, .travel-legend { display: flex; flex-wrap: wrap; gap: 4px; }
.travel-resources .tag { white-space: nowrap; }
.travel-legend { justify-content: end; gap: 6px; }
.travel-note { margin: 0; font-size: .83rem; }
/* #endif */
</style>
