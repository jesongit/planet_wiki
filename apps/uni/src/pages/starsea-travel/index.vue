<script setup lang="ts">
import WikiButton from "../../components/WikiButton.vue";
import WikiImage from "../../components/WikiImage.vue";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { islandResourceGroups, islandUnlockHint, islandUnlockLegend, starseaIslandHref, starseaListPath, starseaMapPath } from "../../../../../src/lib/starsea-travel";
import { mapSpecialties } from '../../../../../src/lib/starsea-specialties';
import IslandResourceTags from "../../components/IslandResourceTags.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";
import { loadVersionedData } from "../../shared/data";
import { navigateToLegacy, pageOptions } from "../../shared/routes";
import { islandStarHint, type TravelData } from "../../shared/starsea";

const data = ref<TravelData>();
const selectedId = ref<number>();
const error = ref(false);
const map = computed(() => data.value?.maps.find(map => map.points.some(pin => pin.id === selectedId.value)));
const islands = computed(() => new Map(data.value?.islands.map(island => [island.id, island])));
const selected = computed(() => selectedId.value === undefined ? undefined : islands.value.get(selectedId.value));
const unlockHint = computed(() => islandUnlockHint(map.value?.points.find(pin => pin.id === selectedId.value)?.unlockVisits));
const groups = computed(() => islandResourceGroups.filter(([group]) => selected.value?.resources?.[group]?.length));

const specialties = computed(() => mapSpecialties(map.value?.points ?? [], id => islands.value.get(id)?.resources));
const category = ref('');
const specialtyKey = ref('');
const page = ref(0);
const pageSize = 12;
const activeGroup = computed(() => specialties.value.find(group => group.key === category.value) ?? specialties.value[0]);
const items = computed(() => activeGroup.value?.items ?? []);
const pages = computed(() => ['creatures', 'specialties'].includes(activeGroup.value?.key ?? '') ? Math.ceil(items.value.length / pageSize) : 1);
const visibleItems = computed(() => pages.value > 1
  ? items.value.slice(page.value * pageSize, (page.value + 1) * pageSize)
  : items.value);
const highlighted = computed(() => items.value.find(item => item.key === specialtyKey.value));
const pins = computed(() => map.value?.points.map(pin => ({ ...pin, match: highlighted.value?.islandIds.includes(pin.id) ?? false })));
function browse(key: string, index = 0) {
  category.value = key;
  page.value = index;
  specialtyKey.value = '';
}
watch(() => map.value?.id, () => browse(''));

function selectIsland(id: number) {
  selectedId.value = id;
  // #ifdef H5
  const hash = "#island-" + id;
  if (location.hash !== hash) history.pushState(history.state, "", hash);
  // #endif
}

function syncSelection(anchor?: string, q?: string) {
  const id = Number(/^island-(\d+)$/.exec(anchor ?? "")?.[1]);
  if (data.value?.maps.some(map => map.points.some(pin => pin.id === id))) {
    selectedId.value = id;
  } else if (Number.isFinite(id) || (!anchor && q?.trim())) {
    // #ifdef H5
    location.replace(starseaListPath + location.search + location.hash);
    // #endif
    // #ifndef H5
    const query = q?.trim() ? "?q=" + encodeURIComponent(q) : "";
    navigateToLegacy(starseaListPath + query + (anchor ? "#" + anchor : ""));
    // #endif
  } else {
    selectedId.value = data.value?.maps[0]?.points[0]?.id;
  }
}

// #ifdef H5
function syncLocation() {
  if (!data.value || location.pathname.replace(/\/$/, "") + "/" !== starseaMapPath) return;
  const { anchor, q } = pageOptions();
  syncSelection(anchor, q);
}
onMounted(() => window.addEventListener("hashchange", syncLocation));
onUnmounted(() => window.removeEventListener("hashchange", syncLocation));
// #endif

onLoad(async options => {
  try {
    data.value = await loadVersionedData<TravelData>("starseaTravel");
    const { q, anchor } = pageOptions(options);
    syncSelection(anchor, q);
  } catch {
    error.value = true;
  }
});

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

function shareOptions() {
  const island = selected.value;
  const pin = map.value?.points.find(point => point.id === island?.id);
  return {
    path: "/pages/starsea-travel/index", title: island ? island.name + " · 星海旅行" : "星海旅行",
    query: { anchor: island ? "island-" + island.id : undefined },
    imageUrl: pin?.icon ? asset(pin.icon) : undefined,
  };
}
onShareAppMessage(() => shareCard(shareOptions()));
onShareTimeline(() => shareTimeline(shareOptions()));
// #endif
</script>

<template>
  <WikiShell :active="starseaMapPath">
    <h1 class="sr-only">星海旅行</h1>
    <text v-if="!data" class="wiki-muted">{{ error ? "旅行数据加载失败" : "正在读取旅行数据…" }}</text>
    <view v-if="map && selected" class="travel-atlas">
      <view class="travel-toolbar">
        <view class="guide-switcher" role="group" aria-label="地图星域">
          <WikiButton v-for="zone in data?.maps" :key="zone.id" class="guide-switcher-tab" :class="{ 'is-selected': zone.id === map.id }" type="button"
            :aria-pressed="zone.id === map.id" @click="zone.id !== map.id && selectIsland(zone.points[0].id)">{{ zone.name }}</WikiButton>
        </view>
        <WikiLink class="filter-quick-link travel-list-button" :href="starseaListPath">岛屿列表</WikiLink>
      </view>
      <view v-if="activeGroup" class="specialties" role="group" :aria-label="map.name + '资源'">
        <view class="specialty-head">
          <strong>星域资源</strong>
          <text class="specialty-hint" role="status">{{ highlighted ? (activeGroup.key === 'abundanceChest' ? '已标黄 ' : highlighted.name + ' · ') + highlighted.islandIds.length + ' 座岛' : '点击物品，标黄产出岛屿' }}</text>
          <WikiButton v-if="highlighted" class="specialty-reset" @click="specialtyKey = ''">清除</WikiButton>
        </view>
        <view class="specialty-tabs">
          <WikiButton v-for="group in specialties" :key="group.key" class="specialty-tab" :class="{ active: group.key === activeGroup.key }"
            :aria-pressed="group.key === activeGroup.key" @click="group.key !== activeGroup.key && browse(group.key)">{{ group.label }}</WikiButton>
        </view>
        <view class="specialty-grid" :class="{ 'compact-items': activeGroup.key === 'other' || activeGroup.key === 'abundanceChest' }">
          <WikiButton v-for="item in visibleItems" :key="item.key" class="specialty-item" :class="[item.tier ? 'island-q-' + item.tier : '', { marked: specialtyKey === item.key }]"
            :aria-pressed="specialtyKey === item.key" :title="item.name + (item.specialty ? ' · ' + item.specialty : '') + ' · ' + item.islandIds.length + ' 座岛'"
            @click="specialtyKey = specialtyKey === item.key ? '' : item.key">
            <WikiImage v-if="item.icon" class="specialty-icon" style="max-width:24px;max-height:24px;flex:none" :src="asset(item.icon)" mode="aspectFit" alt="" />
            <text>{{ item.name }}</text>
          </WikiButton>
        </view>
        <view v-if="pages > 1" class="specialty-pages">
          <WikiButton class="specialty-tab" :disabled="page === 0" @click="browse(activeGroup.key, page - 1)">上一页</WikiButton>
          <text>{{ page + 1 }} / {{ pages }}</text>
          <WikiButton class="specialty-tab" :disabled="page + 1 >= pages" @click="browse(activeGroup.key, page + 1)">下一页</WikiButton>
        </view>
      </view>
      <view class="travel-map" role="region" aria-label="星海地图">
        <view v-if="map.encounters.length" class="travel-encounters" role="list" :aria-label="map.name + '可初次偶遇的友邻'">
          <view v-for="encounter in map.encounters" :key="encounter.neighborId" class="travel-encounter" role="listitem">
            <strong>{{ encounter.neighbor }}</strong>
            <text class="travel-encounter-note">{{ encounter.island }}</text>
            <text v-if="encounter.note" class="travel-encounter-note">{{ encounter.note }}</text>
          </view>
        </view>
        <view :key="map.id" class="travel-map-region" role="group" :aria-label="map.name + '地图'"
          :style="{ paddingTop: map.background.height / map.background.width * 100 + '%' }">
          <WikiImage class="travel-map-background" style="width:100%;height:100%" :src="asset(map.background.src)" mode="scaleToFill" />
          <WikiLink v-for="pin in pins" :key="pin.id" class="travel-pin" :class="{ 'is-match': pin.match, 'is-selected': pin.id === selectedId, 'is-special': !!pin.unlockVisits }" :href="starseaIslandHref(pin.id)" inline
            :style="{ left: pin.x * 100 + '%', top: pin.y * 100 + '%' }" :data-unlock-visits="pin.unlockVisits"
            :aria-current="pin.id === selectedId ? 'true' : undefined" @follow="selectIsland(pin.id)">
            <WikiImage class="travel-pin-icon" style="width:100%;height:100%" :src="asset(pin.icon)" mode="aspectFit" />
            <text class="travel-pin-label">{{ pin.unlockVisits ? '★' : '' }}{{ pin.name }}</text>
          </WikiLink>
        </view>
        <p class="travel-region-name">{{ islandUnlockLegend }}</p>
      </view>
      <view class="travel-details">
        <text class="sr-only" role="status">已选中{{ selected.name }}，{{ unlockHint }}</text>
        <view :key="selected.id" class="travel-island-card" role="region" aria-label="选中岛屿" tabindex="0">
          <article :id="'island-' + selected.id">
            <header>
              <p class="travel-region-name">{{ map.name }}</p>
              <h2 class="travel-island-name">{{ selected.name }}</h2>
              <p v-if="unlockHint" class="travel-region-name">{{ unlockHint }}</p>
            </header>
            <view class="travel-meta">
              <text v-if="selected.islandType" class="tag tag-xs tag-purple">{{ selected.islandType }}</text>
              <text v-if="selected.themeRaw && selected.themeRaw !== selected.islandType" class="tag tag-xs tag-blue">{{ selected.themeRaw }}</text>
            </view>
            <p v-if="selected.resources?.creatures?.length" class="travel-region-name">{{ islandStarHint }}</p>
            <dl v-if="groups.length" class="travel-resource-groups">
              <view v-for="[group, label] in groups" :key="group" class="travel-resource-group">
                <dt class="travel-group-name">{{ label }}</dt>
                <dd class="travel-group-items"><IslandResourceTags :group="group" :items="selected.resources?.[group]" :theme="selected.themeRaw" /></dd>
              </view>
            </dl>
            <p v-else>暂无资源记录。</p>
          </article>
        </view>
      </view>
    </view>
  </WikiShell>
</template>

<style scoped>
.travel-atlas {
  display: grid; grid-template-columns: minmax(0, 1fr);
  align-items: start; grid-template-areas: "toolbar" "products" "map" "detail"; gap: 12px 16px;
}
.travel-toolbar { grid-area: toolbar; display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.travel-list-button { margin-left: auto; white-space: nowrap; }
.travel-map { grid-area: map; min-width: 0; }
.travel-map-region { position: relative; overflow: hidden; border-radius: 12px; background: #15233d; }
.travel-map-background { position: absolute; inset: 0; display: block; width: 100%; height: 100%; }
.travel-pin {
  --icon-size: 26px;
  position: absolute; transform: translate(-50%, -50%); display: grid; place-items: center;
  width: var(--icon-size); height: var(--icon-size); border-radius: 50%; color: #fff; text-decoration: none;
}
.travel-pin.is-special { color: #ffd35e; }
.travel-pin.is-selected::after {
  content: ""; position: absolute; inset: -3px; pointer-events: none;
  border: 2px solid #ff5360; border-radius: 50%; box-shadow: 0 0 0 1px #15233d;
}
.travel-pin-icon {
  display: block; width: 100%; height: 100%;
  filter: sepia(1) saturate(4) drop-shadow(0 0 3px #ffd35ea8);
}
.travel-pin-label {
  position: absolute; top: calc(100% + 1px); padding: 0 .28em; border-radius: 4px;
  background: #131c30ed; font-size: .64rem; font-weight: 700; white-space: nowrap;
}
/* #ifdef H5 */
.travel-pin:hover, .travel-pin:focus-visible,
/* #endif */
.travel-pin.is-selected { z-index: 1; }
/* #ifdef H5 */
.travel-pin:hover .travel-pin-icon, .travel-pin:focus-visible .travel-pin-icon,
/* #endif */
.travel-pin.is-selected .travel-pin-icon {
  filter: sepia(1) saturate(4) drop-shadow(0 0 5px #ffd35ea8);
}
.travel-details { grid-area: detail; display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.travel-island-card {
  flex: 1 1 auto; min-height: 0; min-width: 0; padding: clamp(.85rem, 2vw, 1.3rem);
  border: 1px solid var(--line-soft); border-radius: 12px; background: var(--paper-card);
}
.travel-region-name { margin: 0; color: var(--ink-muted); font-size: .84rem; }
.travel-island-name { margin: 0; font-size: 1.4rem; font-weight: 700; }
.travel-meta { display: flex; flex-wrap: wrap; gap: .35rem; margin: .6rem 0 0; }
.travel-resource-groups { margin: .8rem 0; }
.travel-resource-group { padding: .58rem 0; border-top: 1px solid var(--line-soft); }
.travel-group-name { margin-bottom: .3rem; font-size: .9rem; font-weight: 700; }
.travel-group-items { margin: 0; }
.specialties { grid-area: products; min-width: 0; padding: 10px; border: 1px solid var(--line-soft); border-radius: 12px; background: var(--paper-card); }
.specialty-head, .specialty-tabs, .specialty-pages { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.specialty-head { font-size: 14px; min-height: 26px; }
.specialty-hint { font-size: 12px; color: var(--ink-muted); flex: 1; text-align: right; }
.specialty-tabs { margin: 5px 0 8px; gap: 3px; }
.specialty-pages { margin-top: 8px; justify-content: center; font-size: 12px; }
.specialty-tab, .specialty-item, .specialty-reset { margin: 0; padding: 5px 7px; border: 0; border-radius: 7px; font-size: 12px; line-height: 1.35; color: var(--ink-2); background: transparent; }
.specialty-tab::after, .specialty-item::after, .specialty-reset::after { border: 0; }
.specialty-reset, .specialty-tab.active { color: var(--blue-ink); background: var(--paper-soft); font-weight: 700; }
.specialty-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(94px, 1fr)); gap: 5px; }
.specialty-item { display: flex; align-items: center; gap: 4px; text-align: left; background: var(--paper-soft); padding: 5px; min-width: 0; }
.specialty-icon { width: 24px; height: 24px; flex: none; }
.specialty-grid.compact-items { display: flex; flex-wrap: wrap; }
.compact-items .specialty-item { flex: 0 0 auto; width: auto; max-width: 100%; box-sizing: border-box; padding-inline: 8px; white-space: nowrap; }
.specialty-item.marked, .travel-pin.is-match .travel-pin-label { background: #ffe16a; color: #422d08; box-shadow: inset 0 0 0 1px #d49a14; font-weight: 700; }
.travel-pin.is-match { background: #ffdc5366; box-shadow: 0 0 0 3px #ffdc44, 0 0 12px 4px #ffdd54a8; }
.travel-pin.is-match.is-selected { box-shadow: 0 0 0 6px #ffdc44; }
@media (max-width: 480px) {
  .specialty-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .specialty-tab { padding: 6px 4px; }
  .specialty-icon { width: 20px; height: 20px; }
}
.travel-encounters { margin-bottom: 10px; display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 6px; }
.travel-encounter {
  display: grid; align-content: start; gap: 2px; padding: .45rem .25rem; text-align: center;
  border: 1px solid var(--line-soft); border-radius: 8px; background: var(--paper-soft);
  font-size: .75rem; line-height: 1.35; overflow-wrap: anywhere;
}
.travel-encounter-note { color: var(--ink-muted); }
/* #ifdef H5 */
.travel-map-region { container-type: inline-size; }
.travel-pin { --icon-size: clamp(22px, 7.2cqw, 42px); }
.travel-pin-label { font-size: clamp(.64rem, 2.4cqw, .84rem); }
@media (min-width: 761px) {
  .travel-atlas { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-areas: "toolbar toolbar" "products products" "map detail"; }

}
@media (max-width: 760px) { .travel-toolbar .guide-switcher-tab { padding-inline: .45rem; } }
/* #endif */
</style>
