<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import CatalogCard from "../../components/CatalogCard.vue";
import FilterPicker from "../../components/FilterPicker.vue";
import WikiShell from "../../components/WikiShell.vue";
import { loadVersionedData } from "../../shared/data";
import { preferenceFilters, type Neighbor } from "../../shared/neighbors";
import { pageOptions } from "../../shared/routes";
import { matchesTerms, searchTerms } from "../../shared/search";

const neighbors = ref<Neighbor[]>();
const failed = ref(false);
const keyword = ref("");
const filter = ref("");
const visible = computed(() => {
  const terms = searchTerms(keyword.value);
  return neighbors.value?.filter(n => {
    const counts = [n.prefs.like.length, n.prefs.dislike.length, n.affinity.length, n.decor.length];
    return (!filter.value || counts[preferenceFilters.indexOf(filter.value)] > 0) &&
      matchesTerms(terms, n.name, n.en, n.npcId, ...[...n.prefs.like, ...n.prefs.dislike].map(gift => gift.name));
  }) ?? [];
});
function tags(neighbor: Neighbor) {
  return [
    ...neighbor.prefs.like.slice(0, 3).map(gift => "偏爱 · " + gift.name),
    ...neighbor.prefs.dislike.slice(0, 2).map(gift => "反感 · " + gift.name),
  ];
}
function load() {
  failed.value = false;
  loadVersionedData<Neighbor[]>("neighbors").then(value => { neighbors.value = value; }, () => { failed.value = true; });
}
onLoad(options => {
  keyword.value = pageOptions(options).q ?? "";
  load();
});
</script>

<template>
  <WikiShell active="/neighbors/">
    <view class="wiki-stack">
      <view class="filter-bar wiki-stack">
        <text class="wiki-title" role="heading" aria-level="1">友邻档案</text>
        <input v-model="keyword" class="wiki-input" placeholder="搜索友邻、ID 或偏好礼物" aria-label="搜索友邻" />
        <view class="wiki-row"><FilterPicker v-model="filter" label="档案筛选" :options="preferenceFilters" /></view>
      </view>
      <view v-if="failed" class="wiki-row"><text>友邻档案加载失败</text><button class="wiki-button" @click="load">重试</button></view>
      <text v-else-if="!neighbors" class="wiki-muted">正在读取友邻档案…</text>
      <template v-else>
        <text class="wiki-muted">{{ visible.length ? `共 ${visible.length} 位友邻` : "没有符合条件的友邻" }}</text>
        <view class="grid compact-grid neighbor-grid">
          <CatalogCard v-for="neighbor in visible" :key="neighbor.npcId" :name="neighbor.name" :icon="neighbor.avatar"
            :href="'/neighbors/' + neighbor.npcId + '/'" :sub="neighbor.quotes[0]" :tags="tags(neighbor)" />
        </view>
      </template>
    </view>
  </WikiShell>
</template>
