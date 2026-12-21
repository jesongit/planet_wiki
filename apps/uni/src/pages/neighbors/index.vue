<script setup lang="ts">
import { useCatalogBatch } from "../../shared/catalog-batch";
import { computed, shallowRef, ref, watch } from "vue";
import { useCatalogDialog } from '../../shared/catalog-dialog';
import NeighborDetail from './detail.vue';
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
import { catalogError, loadListData } from "./data";
import type { Neighbor as BaseNeighbor } from "../../shared/neighbors";
import { senderId } from '../../shared/neighbor-letters';
import { hasLetters, type Correspondent } from './letters';
import NeighborLetters from './NeighborLetters.vue';
type Neighbor = BaseNeighbor & Correspondent & { giftSource?: string };
import { pageOptions } from "../../shared/routes";
import { facetMatches } from "../../shared/filters";
import { matchesTerms, searchTerms } from "../../shared/search";

const neighbors = shallowRef<Neighbor[]>();
const selection = ref<GiftSelection>();
const { detailId, openDetail, closeDetail } = useCatalogDialog();
const detailAnchor = ref('');
const letterQuery = ref('');
const letterId = ref(0);
const detailSender = shallowRef<Correspondent>();
const sender = computed(() => detailSender.value ?? neighbors.value?.find(person => person.npcId === letterId.value && hasLetters(person)));
function closeLetters() {
  detailSender.value = undefined;
  letterId.value = 0;
  letterQuery.value = '';
}
watch(detailId, (_, previous) => {
  if (previous) {
    detailAnchor.value = '';
    closeLetters();
    selection.value = undefined;
  }
});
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
  const params = pageOptions(options);
  const id = Number(params.id);
  detailId.value = Number.isSafeInteger(id) && id > 0 ? id : 0;
  detailAnchor.value = detailId.value ? params.anchor ?? '' : '';
  if (detailAnchor.value === 'letters') letterQuery.value = params.q ?? '';
  else keyword.value = params.q ?? '';
  if (!detailId.value) letterId.value = senderId(params.letters);
  load();
});

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

function shareOptions() {
  const id = detailId.value || sender.value?.npcId;
  const entry = neighbors.value?.find(person => person.npcId === id);
  return {
    path: '/pages/neighbors/index',
    title: sender.value ? sender.value.name + '的来信' : entry ? entry.name + ' · 友邻档案' : '友邻档案',
    query: { id, anchor: sender.value ? 'letters' : undefined },
    imageUrl: entry?.avatar ? asset(entry.avatar) : undefined,
  };
}
onShareAppMessage(() => shareCard(shareOptions()));
onShareTimeline(() => shareTimeline(shareOptions()));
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
        <WikiLink class="neighbor-card-head" :class="{ 'has-letters': hasLetters(neighbor) }" inline :href="'/neighbors/?id=' + neighbor.npcId" aria-haspopup="dialog" @follow="openDetail(neighbor.npcId)">
          <view class="neighbor-avatar-frame">
            <WikiImage v-if="neighbor.avatar" loading="lazy" class="neighbor-portrait" :src="asset(neighbor.avatar)" :alt="neighbor.name + '的头像'" mode="aspectFit" />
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
        <WikiButton v-if="hasLetters(neighbor)" class="neighbor-letter-button" :title="'查看' + neighbor.name + '的来信'"
          :aria-label="'查看' + neighbor.name + '的来信'" aria-haspopup="dialog" @click.stop="letterId = neighbor.npcId">
          <view class="letter-envelope" aria-hidden="true"><view class="letter-seal" /></view>
        </WikiButton>
        <NeighborGifts @select="selection = $event" :neighbor="neighbor" compact />
        <text v-if="neighbor.giftSource" class="wiki-muted">{{ neighbor.giftSource }}</text>
      </article>
    </view>
    <NeighborDetail v-if="detailId && !selection && !sender" :key="detailId" :npc-id="detailId" :anchor="detailAnchor"
      @close="closeDetail()" @letters="detailAnchor = ''; detailSender = $event" @gift="selection = $event" />
    <GiftDialog v-if="selection" :selection="selection" @close="selection = undefined" />
    <NeighborLetters v-if="sender" :key="sender.npcId" :person="sender" :initial-query="letterQuery" @close="closeLetters" />
  </WikiShell>
</template>

<style scoped>
.neighbor-card-head.has-letters { padding-right: 36px; }
.neighbor-card .neighbor-letter-button {
  position: absolute; top: 8px; right: 8px; margin: 0; padding: 0; width: 38px; height: 38px;
  display: flex; align-items: center; justify-content: center; cursor: pointer;
  border: 1px solid var(--line-soft); border-radius: 50%; background: var(--yellow-soft);
}
.neighbor-letter-button::after { border: none; }
.neighbor-letter-button:hover, .neighbor-letter-button:focus-visible { border-color: var(--ink-2); }
.letter-envelope {
  position: relative; box-sizing: border-box; width: 22px; height: 16px; overflow: hidden;
  border: 1.5px solid #86512b; border-radius: 4px; transform: rotate(-8deg);
  background: linear-gradient(145deg, transparent 48%, #ca9557 49% 53%, transparent 54%),
    linear-gradient(35deg, #ffe4ad 48%, #ca9557 49% 53%, #ffdf9b 54%);
  box-shadow: 0 2px 0 rgba(110, 68, 23, .16);
}
.letter-envelope::before {
  content: ''; position: absolute; width: 16px; height: 16px; top: -12px; left: 50%;
  border: 1px solid #ad713e; border-radius: 2px; background: #fff8df; transform: translateX(-50%) rotate(45deg);
}
.letter-seal { position: absolute; top: 5px; left: 50%; transform: translateX(-50%); width: 5px; height: 5px; border-radius: 50%; background: #c54335; box-shadow: 0 0 0 1px #ffecbe; }
</style>
