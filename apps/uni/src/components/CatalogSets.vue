<script setup lang="ts">
// #ifdef H5
import ZoomPhoto from "./ZoomPhoto.vue";
// #endif
import { computed, ref } from "vue";
import { itemQuality } from "../../../../src/lib/catalog-quality";
import CatalogCard from "./CatalogCard.vue";
// #ifdef H5
import CatalogItemSummary from "./CatalogItemSummary.vue";
// #endif
import CollectButton from "./CollectButton.vue";
import WikiLink from "./WikiLink.vue";
import WikiShell from "./WikiShell.vue";
import { asset } from "../shared/assets";
import { catalogCategory, catalogEntryHref, catalogOrder, catalogTags, catalogTitles, type CatalogDetail, type CatalogItem, type CatalogKind, type CatalogSet } from "../shared/catalog";
import { loadChunk, loadVersionedData } from "../shared/data";
import { isCollected, toggleCatalogSet } from "../shared/journal";
import { matchesTerms, searchTerms } from "../shared/search";

const props = defineProps<{ kind: CatalogKind; setId?: number }>();
const { kind, setId } = props;
const title = kind === "furniture" ? "家具套组" : "服装套组";
const catalogHref = `/${kind}/`;
const baseHref = catalogHref + "sets/";
const detail = setId !== undefined;
const sets = ref<CatalogSet[]>();
const index = ref(new Map<number, number>());
const members = ref(new Map<number, CatalogItem & CatalogDetail>());
const status = ref<"loading" | "error" | "ready">("loading");
const set = computed(() => sets.value?.find(row => row.id === setId));
const keyword = ref("");
const matching = computed(() => {
  const terms = searchTerms(keyword.value);
  return sets.value?.filter(entry => matchesTerms(terms, entry.name, entry.en, entry.id,
    ...entry.members.map(item => item.name))) ?? [];
});
const count = (entry: CatalogSet) => entry.members.filter(item => isCollected(kind, item.id)).length;
const progress = (entry: CatalogSet) => `已标记 ${count(entry)} / ${entry.members.length}`;
const allMarked = (entry: CatalogSet) => entry.members.length > 0 && count(entry) === entry.members.length;
const setText = (entry: CatalogSet) => allMarked(entry) ? "✓ 已全部标记" : "一键标记全部";
const setLabel = (entry: CatalogSet) => entry.name + "：" + (allMarked(entry) ? "已全部标记（点击取消）" : "一键标记全部");

function markSet(entry: CatalogSet) {
  const { clear, changed } = toggleCatalogSet(kind, entry.members.map(item => item.id));
  const outside = Math.min(entry.outsideCount ?? 0, clear ? entry.members.length : changed);
  const title = (clear ? "已取消该套装的全部标记" : `已标记 ${changed} 件`) + (outside ? `（其中 ${outside} 件不计进度）` : "");
  uni.showToast({ title, icon: "none" });
}

async function load() {
  status.value = "loading";
  await Promise.all([
    loadVersionedData<CatalogSet[]>(kind === "furniture" ? "furnitureSets" : "appearanceSets"),
    detail ? loadVersionedData<CatalogItem[]>(kind === "furniture" ? "furnitureIndex" : "appearanceIndex") : Promise.resolve([]),
  ]).then(async ([entries, items]) => {
    sets.value = entries;
    index.value = new Map([...items].sort(catalogOrder).map((item, i) => [item.id, i]));
    const ids = new Set(set.value?.members.map(({ id }) => id));
    const chunks = new Set(items.filter(item => ids.has(item.id)).map(item => item.chunk));
    const rows = await Promise.all([...chunks].map(chunk => loadChunk<(CatalogItem & CatalogDetail)[]>(kind, chunk)));
    members.value = new Map(rows.flat().filter(item => ids.has(item.id)).map(item => [item.id, item]));
    status.value = "ready";
    if (set.value) uni.setNavigationBarTitle({ title: set.value.name + " · " + title });
  }).catch(() => { status.value = "error"; });
}

load();
</script>

<template>
  <WikiShell :active="baseHref">
      <view v-if="!detail" class="inline-action-strip">
        <h1 class="sr-only">{{ title }}</h1>
        <input v-model="keyword" class="wiki-input" placeholder="搜索套装或单品名称" aria-label="搜索套装或单品名称" />
        <text v-if="sets" class="portal-count-pill">共 {{ matching.length }} 套{{ kind === 'furniture' ? '主题家具' : '风格服装' }}</text>
        <!-- #ifndef H5 -->
        <WikiLink :href="catalogHref" class="today-block-link">← 返回{{ catalogTitles[kind] }}图鉴</WikiLink>
        <!-- #endif -->
      </view>
      <text v-if="status === 'loading'" class="wiki-muted">正在读取套装…</text>
      <view v-else-if="status === 'error'" class="wiki-row"><text>套装加载失败</text><button class="wiki-button" @click="load">重试</button></view>
      <view v-else-if="!detail" class="grid" :class="kind === 'appearance' ? 'grid-4 suit-sets-grid' : 'grid-3'">
        <CatalogCard v-for="entry in matching" :key="entry.id" :name="entry.name" :cover="entry.icon || entry.iconBig" :suit="kind === 'appearance'"
          :tier="itemQuality(entry.decorQualityRank)?.tier"
          :class="{ 'suit-set-card': kind === 'appearance' }" :href="baseHref + entry.id + '/'" :sub="entry.en">
          <template #head-right><text class="tag tag-gold">{{ entry.members.length }} 件</text></template>
          <p v-if="entry.desc" class="card-desc">{{ entry.desc }}</p>
          <view class="card-actions set-collect">
            <text class="kv-label" data-set-progress>{{ progress(entry) }}</text>
            <button type="button" class="btn btn-sm set-collect-btn" :class="allMarked(entry) ? 'btn-primary' : 'btn-secondary'"
              :aria-pressed="allMarked(entry)" :aria-label="setLabel(entry)" :title="setLabel(entry)" @click="markSet(entry)">
              {{ setText(entry) }}
            </button>
          </view>
        </CatalogCard>
      </view>
      <text v-else-if="!set">未找到该套装</text>
      <template v-else>
        <article class="detail-sheet set-hero-sheet">
          <view class="set-hero-grid" :class="{ 'is-suit-hero': kind === 'appearance' }">
            <view v-if="set.icon || set.iconBig" class="set-hero-cover" :class="{ 'is-suit': kind === 'appearance' }">
              <!-- #ifdef H5 -->
              <ZoomPhoto :path="(set.icon || set.iconBig)!" :alt="set.name" />
              <!-- #endif -->
              <!-- #ifndef H5 -->
              <image class="set-hero-image" :src="asset((set.icon || set.iconBig)!)" mode="aspectFit" />
              <!-- #endif -->
            </view>
            <view class="set-hero-info">
              <view class="detail-title-bar">
                <h1 class="detail-entry-title">{{ set.name }}</h1>
                <text v-if="set.en" class="detail-entry-en">{{ set.en }}</text>
              </view>
              <view class="card-meta">
                <text class="tag" :class="kind === 'furniture' ? 'tag-green' : 'tag-purple'">{{ title }}</text>
                <text class="tag tag-gold">共 {{ set.members.length }} 件{{ kind === 'furniture' ? '成员' : '单品' }}</text>
              </view>
              <blockquote v-if="set.desc" class="storybook-quote">{{ set.desc }}</blockquote>
              <view class="set-hero-actions">
                <text class="kv-label" data-set-progress>{{ progress(set) }}</text>
                <WikiLink :href="baseHref" class="btn btn-secondary btn-sm">← 返回全部{{ title }}</WikiLink>
                <button type="button" class="btn btn-sm set-collect-btn" :class="allMarked(set) ? 'btn-primary' : 'btn-secondary'"
                  :aria-pressed="allMarked(set)" :aria-label="setLabel(set)" :title="setLabel(set)" @click="markSet(set)">
                  {{ setText(set) }}
                </button>
              </view>
            </view>
            <!-- #ifdef H5 -->
            <section v-if="set.frames?.length" class="detail-section set-hero-frames">
              <h3>实机动态展示帧（{{ set.frames.length }}）</h3>
              <div class="media-grid-2"><div v-for="(frame, index) in set.frames" :key="frame" class="media-card-img is-contain">
                <ZoomPhoto :path="frame" :alt="set.name + '展示 ' + (index + 1)" />
              </div></div>
            </section>
            <!-- #endif -->
          </view>
        </article>
        <section class="wiki-section">
        <view class="section-head"><view class="section-title-group">
          <image class="official-star-bullet" :src="asset('official/star-brown.png')" mode="aspectFit" />
          <h2 class="section-title">套组成员一览</h2><text class="portal-count-pill">{{ set.members.length }} 件</text>
        </view></view>
        <view class="grid compact-grid" :class="{ 'furniture-grid': kind === 'furniture' }">
          <CatalogCard v-for="item in set.members" :key="item.id" :name="item.name" :icon="item.icon"
            :href="index.has(item.id) ? catalogEntryHref(kind, item.id, index.get(item.id)!) : undefined"
            :tier="itemQuality(members.get(item.id)?.decorQualityRank)?.tier"
            :tier-label="kind === 'furniture' ? members.get(item.id)?.group : members.has(item.id) ? catalogCategory(members.get(item.id)!) : undefined">
            <template #actions><CollectButton :kind="kind" :id="item.id" /></template>
            <template #sub>
              <text v-for="tag in members.get(item.id)?.propertyTags" :key="tag.text" class="tag tag-xs" :class="tag.tone">{{ tag.text }}</text>
            </template>
            <!-- #ifdef H5 -->
            <CatalogItemSummary v-if="members.has(item.id)" :item="members.get(item.id)!" :kind="kind" />
            <!-- #endif -->
            <!-- #ifndef H5 -->
            <view v-if="members.get(item.id)?.mats?.length" class="mat-list">
              <text v-for="mat in members.get(item.id)?.mats" :key="mat.id" class="mat-pill mat-pill-sm">{{ mat.name }} ×{{ mat.qty }}</text>
            </view>
            <view class="card-source-line">获取 · {{ members.get(item.id)?.source || item.source || '待补录' }}</view>
            <!-- #endif -->
          </CatalogCard>
        </view>
        </section>
      </template>
  </WikiShell>
</template>
