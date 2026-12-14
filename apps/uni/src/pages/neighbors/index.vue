<script setup lang="ts">
import { useCatalogBatch } from "../../shared/catalog-batch";
import { computed, shallowRef, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import CatalogFilters from "../../components/CatalogFilters.vue";
import GiftDialog from "../../components/GiftDialog.vue";
import type { GiftSelection } from "../../shared/neighbors";
import NeighborGifts from "../../components/NeighborGifts.vue";
import WikiButton from "../../components/WikiButton.vue";
import WikiImage from "../../components/WikiImage.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";
import { catalogError, loadListData } from "../../shared/data";
import type { Neighbor } from "../../shared/neighbors";
import { pageOptions } from "../../shared/routes";
import { facetMatches } from "../../shared/filters";
import { matchesTerms, searchTerms } from "../../shared/search";

const neighbors = shallowRef<Neighbor[]>();
const selection = ref<GiftSelection>();
const failed = ref("");
const keyword = ref("");
const filters = ref<Record<string, string>>({});
const filterCards = computed(() => neighbors.value?.map(({ encounterArea }) => ({ encounterArea })) ?? []);
const visible = computed(() => {
  const terms = searchTerms(keyword.value);
  return neighbors.value?.filter(n => {
    return facetMatches(filters.value.encounterArea, n.encounterArea) &&
      (!terms.length || matchesTerms(terms, n.name, n.en, n.npcId, n.encounterArea, n.encounterIsland?.name, ...[...n.prefs.like, ...n.prefs.dislike].map(gift => gift.name)));
  }) ?? [];
});
const { rendered } = useCatalogBatch("neighbors",
  () => visible.value, [keyword, filters]);
function load() {
  failed.value = "";
  loadListData<Neighbor[]>("neighbors").then(value => {
    neighbors.value = [...value].sort((a, b) => Number(Boolean(b.prefs.like.length)) - Number(Boolean(a.prefs.like.length)) || a.npcId - b.npcId);
  }, reason => { failed.value = catalogError(reason, "友邻档案加载失败"); });
}
onLoad(options => {
  keyword.value = pageOptions(options).q ?? "";
  load();
});

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

const shareOptions = { path: "/pages/neighbors/index", title: "友邻档案" };
onShareAppMessage(() => shareCard(shareOptions));
onShareTimeline(() => shareTimeline(shareOptions));
// #endif
</script>

<template>
  <WikiShell active="/neighbors/">
    <h1 class="sr-only">友邻档案</h1>
    <CatalogFilters v-model:query="keyword" v-model:values="filters" kind="neighbors" :cards="filterCards" :total="filterCards.length" :shown="visible.length" />
    <view v-if="failed" class="wiki-row"><text>{{ failed }}</text><WikiButton type="button" class="wiki-button" @click="load">重试</WikiButton></view>
    <text v-else-if="!neighbors" class="wiki-muted">正在读取友邻档案…</text>
    <view v-else class="grid grid-3 neighbors-grid">
      <article v-for="neighbor in rendered" :key="neighbor.npcId" class="card card-hover neighbor-card">
        <WikiLink class="neighbor-card-head" :href="'/neighbors/' + neighbor.npcId + '/'">
          <view class="neighbor-avatar-frame">
            <WikiImage v-if="neighbor.avatar" loading="lazy" class="neighbor-portrait" :src="asset(neighbor.avatar)" alt="" mode="aspectFit" />
            <text v-else class="neighbor-avatar-fallback">{{ neighbor.name.slice(0, 1) }}</text>
          </view>
          <view class="neighbor-heading">
            <view class="neighbor-name-row">
              <strong class="card-title">{{ neighbor.name }}</strong>
              <text v-if="neighbor.birthday" class="card-tier-pill neighbor-birthday">生日 · {{ neighbor.birthday.month }}月{{ neighbor.birthday.day }}日</text>
            </view>
            <view class="neighbor-sub-tags"><text class="tag tag-xs neighbor-area">邂逅区域 · {{ neighbor.encounterArea }}</text></view>
          </view>
        </WikiLink>
        <NeighborGifts @select="selection = $event" :neighbor="neighbor" compact />
      </article>
    </view>
    <GiftDialog v-if="selection" :selection="selection" @close="selection = undefined" />
  </WikiShell>
</template>
