<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
// #ifdef H5
import CatalogFilters from "../../components/CatalogFilters.vue";
import NeighborGifts from "../../components/NeighborGifts.vue";
// #endif
import FilterPicker from "../../components/FilterPicker.vue";
import SearchField from "../../components/SearchField.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";
import { loadVersionedData } from "../../shared/data";
import { preferenceFilters, type Neighbor } from "../../shared/neighbors";
import { pageOptions } from "../../shared/routes";
import { facetMatches } from "../../shared/filters";
import { matchesTerms, searchTerms } from "../../shared/search";

const neighbors = ref<Neighbor[]>();
const failed = ref(false);
const keyword = ref("");
const draft = ref(keyword.value);
const filter = ref("");
const filters = ref<Record<string, string>>({});
const filterCards = computed(() => neighbors.value?.map(({ encounterArea }) => ({ encounterArea })) ?? []);
const visible = computed(() => {
  const terms = searchTerms(keyword.value);
  return neighbors.value?.filter(n => {
    const counts = [n.prefs.like.length, n.prefs.dislike.length, n.affinity.length, n.decor.length];
    return (!filter.value || counts[preferenceFilters.indexOf(filter.value)] > 0) &&
      facetMatches(filters.value.encounterArea, n.encounterArea) &&
      matchesTerms(terms, n.name, n.en, n.npcId, n.encounterArea, n.encounterIsland?.name, ...[...n.prefs.like, ...n.prefs.dislike].map(gift => gift.name));
  }) ?? [];
});
const giftGroups = [["like", "偏爱", "tag-green"], ["dislike", "反感", "tag-coral"]] as const;
function load() {
  failed.value = false;
  loadVersionedData<Neighbor[]>("neighbors").then(value => {
    neighbors.value = value;
    // #ifdef H5
    neighbors.value = [...value].sort((a, b) => Number(Boolean(b.prefs.like.length)) - Number(Boolean(a.prefs.like.length)) || a.npcId - b.npcId);
    // #endif
  }, () => { failed.value = true; });
}
onLoad(options => {
  draft.value = keyword.value = pageOptions(options).q ?? "";
  load();
});
</script>

<template>
  <WikiShell active="/neighbors/">
      <!-- #ifdef H5 -->
      <h1 class="sr-only">友邻档案</h1>
      <CatalogFilters v-model:query="keyword" v-model:values="filters" kind="neighbors" :cards="filterCards" :total="filterCards.length" :shown="visible.length" />
      <!-- #endif -->
      <!-- #ifndef H5 -->
      <view class="filter-bar wiki-stack">
        <text class="wiki-title" role="heading" aria-level="1">友邻档案</text>
        <SearchField v-model="draft" input-class="wiki-input" label="搜索友邻" placeholder="搜索友邻、ID 或偏好礼物"
          @submit="keyword = $event" />
        <view class="wiki-row"><FilterPicker v-model="filter" label="档案筛选" :options="preferenceFilters" /></view>
      </view>
      <!-- #endif -->
      <view v-if="failed" class="wiki-row"><text>友邻档案加载失败</text><button class="wiki-button" @click="load">重试</button></view>
      <text v-else-if="!neighbors" class="wiki-muted">正在读取友邻档案…</text>
      <template v-else>
        <view class="grid grid-3">
          <article v-for="neighbor in visible" :key="neighbor.npcId" class="card card-hover neighbor-card">
            <WikiLink class="neighbor-card-head" :href="'/neighbors/' + neighbor.npcId + '/'">
              <view class="neighbor-avatar-frame">
                <!-- #ifdef H5 --><img v-if="neighbor.avatar" :src="asset(neighbor.avatar)" alt="" loading="lazy" /><!-- #endif -->
                <!-- #ifndef H5 --><image v-if="neighbor.avatar" class="neighbor-avatar" :src="asset(neighbor.avatar)" mode="aspectFit" /><!-- #endif -->
                <text v-if="!neighbor.avatar" class="neighbor-avatar-fallback">{{ neighbor.name.slice(0, 1) }}</text>
              </view>
              <view class="neighbor-heading">
                <view class="neighbor-name-row">
                  <strong class="card-title">{{ neighbor.name }}</strong>
                  <text v-if="neighbor.birthday" class="card-tier-pill neighbor-birthday">生日 · {{ neighbor.birthday.month }}月{{ neighbor.birthday.day }}日</text>
                </view>
                <view class="neighbor-sub-tags"><text class="tag tag-xs neighbor-area">邂逅区域 · {{ neighbor.encounterArea }}</text></view>
              </view>
            </WikiLink>
            <!-- #ifdef H5 --><NeighborGifts :neighbor="neighbor" compact /><!-- #endif -->
            <!-- #ifndef H5 -->
            <view v-for="[key, label, tone] in giftGroups" :key="key" class="neighbor-pref-preview">
              <text class="tag tag-xs neighbor-pref-label" :class="tone">{{ label }}</text>
              <view class="mat-list">
                <WikiLink v-for="gift in neighbor.prefs[key]" :key="gift.id" :href="gift.href" class="mat-pill">
                  <image v-if="gift.icon" :src="asset(gift.icon)" class="pill-icon" mode="aspectFit" lazy-load />{{ gift.name }}
                </WikiLink>
                <text v-if="!neighbor.prefs[key].length" class="neighbor-pref-empty">暂无具名礼物</text>
              </view>
            </view>
            <!-- #endif -->
          </article>
        </view>
      </template>
  </WikiShell>
</template>

<style scoped>
.neighbor-avatar { width: 100%; height: 100%; }
</style>
