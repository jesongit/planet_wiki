<script setup lang="ts">
import { useCatalogBatch } from "../../shared/catalog-batch";
import WikiButton from "../../components/WikiButton.vue";
import { computed, shallowRef, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { islandResourceColors, islandResourceGroups, starseaMapPath, starseaListPath } from "../../../../../src/lib/starsea-travel";
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
import CatalogFilters from "../../components/CatalogFilters.vue";
import { loadVersionedData } from "../../shared/data";
import { facetMatches } from "../../shared/filters";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";
import { islandSearch } from "../../shared/search";
import type { TravelData } from "../../shared/starsea";

const data = shallowRef<TravelData>();
const keyword = ref("");
const anchor = ref("");
const error = ref(false);
const filters = ref<Record<string, string>>({});
const dimensions = ["starseaZone", "area", "islandType", "theme"] as const;
const rows = computed(() => data.value?.islands.map(island => {
  const facets = { starseaZone: island.zone ?? "未确认星域", area: island.region, islandType: island.islandType, theme: island.themeRaw };
  const resourceNames = islandResourceGroups.flatMap(([group]) => island.resources?.[group]?.map(item => item.name) ?? []);
  const resources = island.resources;
  const count = [...resources?.flowers ?? [], ...resources?.plants ?? [], ...resources?.other ?? []]
    .filter(item => !('referenceOnly' in item && item.referenceOnly)).length;
  const species = resources?.creatures?.length ?? 0;
  const landing = data.value?.landing;
  const summary = island.islet && landing ? `登陆 ${landing.name} ×${landing.quantity} · ${species || count ? `生物 ${species} / 资源 ${count}` : '资料待补'}` : '';
  return { island: { ...island, summary, hasResources: resourceNames.length > 0 }, facets, resourceNames };
}) ?? []);
const cards = computed(() => rows.value.map(({ facets }) => facets));
const islands = computed(() => {
  const matches = islandSearch(keyword.value);
  return rows.value.filter(({ island, facets, resourceNames }) =>
    dimensions.every(dim => facetMatches(filters.value[dim], facets[dim]))
    && matches(island.id, island.name, island.nameEn, island.region, island.zone, island.islandType,
      island.themeRaw, ...resourceNames)).map(({ island }) => island);
});
const { rendered, afterRender } = useCatalogBatch("islands",
  () => islands.value, [keyword, filters]);
const showSeeds = ref(false);
const seeds = computed(() => {
  if (!showSeeds.value) return [];
  const visible = new Set(islands.value.map(island => island.id));
  const matches = islandSearch(keyword.value);
  return data.value?.seeds.filter(seed => visible.has(seed.islandId) && matches(undefined, seed.name, seed.island, seed.source)) ?? [];
});
const { rendered: seedRows } = useCatalogBatch("island-seeds",
  () => seeds.value, [keyword, filters, showSeeds]);

onLoad(async options => {
  const page = pageOptions(options);
  anchor.value = page.anchor ?? "";
  keyword.value = page.q ?? "";
  await loadVersionedData<TravelData>("starseaTravel").then(value => { data.value = value; }, () => { error.value = true; });
  if (anchor.value) afterRender(() => scrollToAnchor(anchor.value));
});

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

const shareOptions = { path: "/pages/starsea-travel/islands", title: "岛屿列表" };
onShareAppMessage(() => shareCard(shareOptions));
onShareTimeline(() => shareTimeline(shareOptions));
// #endif
</script>

<template>
  <WikiShell :active="starseaMapPath">
    <h1 class="sr-only">岛屿列表</h1>
    <CatalogFilters v-model:query="keyword" v-model:values="filters" kind="starsea-travel" :cards="cards"
      :total="cards.length" :shown="islands.length">
      <template #tools>
        <WikiLink :href="starseaMapPath" class="filter-quick-link">星海地图</WikiLink>
      </template>
    </CatalogFilters>
    <text v-if="!data" class="wiki-muted">{{ error ? "旅行数据加载失败" : "正在读取旅行数据…" }}</text>
    <template v-else>
      <view class="travel-legend" role="group" aria-label="资源标签颜色说明">
        <text class="tag tag-xs travel-specialty">特产</text>
        <text v-for="[group, label] in islandResourceGroups" :key="group" class="tag tag-xs"
          :class="'tag-' + islandResourceColors[group]">{{ label }}</text>
      </view>
      <WikiButton class="filter-quick-link travel-seeds guide-mobile-extra" :aria-expanded="showSeeds" @click="showSeeds = !showSeeds">种子清单</WikiButton>
      <view v-if="showSeeds" class="detail-sheet wiki-stack">
        <text class="wiki-heading">种子清单</text>
        <view v-for="(seed, index) in seedRows" :key="index" class="wiki-row">
          <text class="tag tag-green">{{ seed.name }}{{ seed.quantity === undefined ? "" : " ×" + seed.quantity }}</text>
          <WikiLink class="wiki-button" :href="starseaListPath + '#island-' + seed.islandId">{{ seed.island }}</WikiLink>
          <text class="wiki-muted">{{ seed.referenceOnly ? '参考图' : seed.source }}</text>
        </view>
      </view>
      <div class="travel-table-scroll" tabindex="0" role="region" aria-label="岛屿资源表">
        <view role="table" class="guide-table travel-table" aria-label="岛屿资源">
          <view class="guide-row guide-header" role="row">
            <view role="columnheader" class="guide-cell">岛屿</view><view role="columnheader" class="guide-cell">区域 / 星域</view><view role="columnheader" class="guide-cell">类型 / 主题</view>
            <view class="guide-cell" v-for="[group, label] in islandResourceGroups" :key="group" role="columnheader">{{ label }}</view>
          </view>
          <view class="guide-body" role="rowgroup">
            <view class="guide-row" role="row" v-for="island in rendered" :id="'island-' + island.id" :key="island.id">
              <view class="guide-cell guide-title" role="rowheader">
                {{ island.name }}
                <WikiLink v-if="island.summary" class="travel-secondary tag-link" :href="'/guides/islets/?id=' + island.id">{{ island.summary }}</WikiLink>
                <text v-else-if="!island.hasResources" class="travel-unlisted">暂无资源记录</text>
              </view>
              <view class="guide-cell" role="cell">
                <text class="travel-meta-label">区域</text>{{ island.region }}
                <small v-if="island.zone" class="travel-secondary">
                  <WikiLink v-if="island.mapped" :href="starseaMapPath + '#island-' + island.id">{{ island.zone }}</WikiLink>
                  <template v-else>{{ island.zone }}</template>
                </small>
              </view>
              <view class="guide-cell" role="cell">
                <text class="travel-meta-label">{{ island.islandType ? '类型' : '主题' }}</text>{{ island.islandType || island.themeRaw || "—" }}
                <small v-if="island.islandType && island.themeRaw && island.themeRaw !== island.islandType" class="travel-secondary">{{ island.themeRaw }}</small>
              </view>
              <view class="guide-cell travel-group" role="cell" v-for="[group, label] in islandResourceGroups" :key="group"
                :class="{ 'is-empty': !island.resources?.[group]?.length, 'travel-species': group === 'creatures' }">
                <span class="travel-label">{{ label }}</span>
                <view v-if="island.resources?.[group]?.length" class="travel-resources">
                  <text v-for="(item, index) in island.resources[group]" :key="index" class="tag tag-xs" :title="item.detail"
                    :class="item.specialty ? 'travel-specialty' : 'tag-' + islandResourceColors[group]">{{ item.name }}{{ item.quantity === undefined ? '' : ' ×' + item.quantity }}{{ item.referenceOnly ? '（参考图）' : '' }}</text>
                </view>
                <text v-else>—</text>
              </view>
            </view>
          </view>
        </view>
      </div>
      <p class="travel-note">丰饶宝箱的岛屿对应关系及「每箱仅能开启一次」来自阿城整理的参考图，奖励数量来自客户端配置。</p>
    </template>
  </WikiShell>
</template>

<style scoped>
.travel-legend { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 6px; margin-bottom: 8px; }
.travel-resources { display: flex; flex-wrap: wrap; gap: 4px; min-width: 0; }
.travel-resources .tag { max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
.travel-note { margin: 8px 0 0; font-size: .83rem; }
.travel-specialty.tag { background: #a63812; color: #fff8ef; font-weight: 800; }
[data-theme="night"] .travel-specialty.tag { background: #ffad70; color: #451c0d; }
.travel-seeds { margin-bottom: 8px; }
.travel-table-scroll { min-width: 0; overflow-x: auto; border: 1px solid var(--line-soft); border-radius: 12px; }
.travel-table { width: 100%; min-width: 760px; border-collapse: separate; border-spacing: 0; color: var(--ink); font-size: .83rem; }
.travel-table .guide-body .guide-row:target { background: var(--yellow-soft); }
.travel-table .guide-cell:first-child { position: sticky; left: 0; white-space: nowrap; }
.travel-table .guide-cell { line-height: 1.6; }
.travel-table .guide-cell:nth-child(-n+3) { white-space: nowrap; }
.travel-secondary { display: block; color: var(--ink-muted); }
.travel-secondary.tag-link { font-size: .8125rem; font-weight: 500; text-decoration: underline; }
.travel-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.travel-unlisted, .travel-meta-label { display: none; }
/* #ifdef H5 */
.travel-table .travel-group:not(.is-empty) { min-width: 140px; }
@media (min-width: 1132px) { .travel-table .travel-group.travel-species:not(.is-empty) { min-width: 224px; } }
@media (max-width: 1131px) {
/* #endif */
  .travel-table-scroll { border: none; overflow: visible; }
  .travel-table { display: block; min-width: 0; font-size: .93rem; }
  .travel-table .guide-header { display: none; }
  .travel-table .guide-body { display: grid; gap: 10px; }
  .travel-table .guide-body .guide-row {
    display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px 12px;
    padding: 12px; border: 1px solid var(--line-soft); border-radius: 12px;
    background: var(--paper-card); scroll-margin-top: 80px;
  }
  .travel-table .guide-row .guide-cell { display: block; min-width: 0; padding: 0; border: 0; white-space: normal; }
  .travel-table .guide-row .guide-title {
    position: static; grid-column: 1 / -1; display: flex; align-items: center;
    flex-wrap: wrap; justify-content: space-between; gap: 6px; font-size: 1.1rem;
  }
  .travel-meta-label { display: inline; margin-right: 6px; color: var(--ink-muted); }
  .travel-unlisted { display: inline; font-size: .8rem; color: var(--ink-muted); font-weight: 400; }
  .travel-table .guide-row .travel-group {
    display: grid; grid-column: 1 / -1; grid-template-columns: 5.5em minmax(0, 1fr);
    gap: 6px; padding-top: 7px; border-top: 1px solid var(--line-soft);
  }
  .travel-table .guide-row .travel-group.is-empty { display: none; }
  .travel-label { position: static; width: auto; height: auto; clip-path: none; font-weight: 700; color: var(--ink-2); }
/* #ifdef H5 */
}
/* #endif */
</style>
