<script setup lang="ts">
import { computed, ref } from "vue";
import { itemQuality } from "../../../../src/lib/catalog-quality";
import CatalogCard from "./CatalogCard.vue";
import CollectButton from "./CollectButton.vue";
import WikiLink from "./WikiLink.vue";
import WikiShell from "./WikiShell.vue";
import { asset } from "../shared/assets";
import { catalogCategory, catalogEntryHref, catalogOrder, catalogTags, catalogTitles, type CatalogDetail, type CatalogItem, type CatalogKind, type CatalogSet } from "../shared/catalog";
import { loadChunk, loadVersionedData } from "../shared/data";
import { isCollected } from "../shared/journal";

const props = defineProps<{ kind: CatalogKind; setId?: number }>();
const { kind, setId } = props;
const title = catalogTitles[kind] + "套装";
const catalogHref = `/${kind}/`;
const baseHref = catalogHref + "sets/";
const detail = setId !== undefined;
const sets = ref<CatalogSet[]>();
const index = ref(new Map<number, number>());
const members = ref(new Map<number, CatalogItem & CatalogDetail>());
const status = ref<"loading" | "error" | "ready">("loading");
const set = computed(() => sets.value?.find(row => row.id === setId));
const count = (entry: CatalogSet) => entry.members.filter(item => isCollected(kind, item.id)).length;
const progress = (entry: CatalogSet) => `${count(entry)} / ${entry.members.length} 已收集`;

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
    <view class="wiki-stack">
      <view v-if="!detail" class="inline-action-strip">
        <h1 class="sr-only">{{ title }}</h1>
        <text v-if="sets" class="portal-count-pill">共 {{ sets.length }} 个套装</text>
        <WikiLink :href="catalogHref" class="today-block-link">← 返回{{ catalogTitles[kind] }}图鉴</WikiLink>
      </view>
      <text v-if="status === 'loading'" class="wiki-muted">正在读取套装…</text>
      <view v-else-if="status === 'error'" class="wiki-row"><text>套装加载失败</text><button class="wiki-button" @click="load">重试</button></view>
      <view v-else-if="!detail" class="grid" :class="kind === 'appearance' ? 'grid-4 suit-sets-grid' : 'grid-3'">
        <CatalogCard v-for="entry in sets" :key="entry.id" :name="entry.name" :cover="entry.icon || entry.iconBig" :suit="kind === 'appearance'"
          :class="{ 'suit-set-card': kind === 'appearance' }" :href="baseHref + entry.id + '/'" :sub="entry.en">
          <template #head-right><text class="tag tag-gold">{{ entry.members.length }} 件</text></template>
          <p v-if="entry.desc" class="card-desc">{{ entry.desc }}</p>
          <text class="kv-label">{{ progress(entry) }}</text>
          <view class="flat-bar"><view class="flat-bar-fill" :style="{ width: (entry.members.length ? count(entry) * 100 / entry.members.length : 0) + '%' }" /></view>
        </CatalogCard>
      </view>
      <text v-else-if="!set">未找到该套装</text>
      <template v-else>
        <article class="detail-sheet set-hero-sheet">
          <view class="set-hero-grid" :class="{ 'is-suit-hero': kind === 'appearance' }">
            <view v-if="set.icon || set.iconBig" class="set-hero-cover" :class="{ 'is-suit': kind === 'appearance' }">
              <!-- #ifdef H5 -->
              <img :src="asset((set.icon || set.iconBig)!)" :alt="set.name" />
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
                <text class="tag tag-green">{{ title }}</text><text class="tag tag-gold">共 {{ set.members.length }} 件成员</text>
              </view>
              <blockquote v-if="set.desc" class="storybook-quote">{{ set.desc }}</blockquote>
              <text v-if="set.source" class="wiki-muted">套装来源 · {{ set.source }}</text>
              <view class="set-hero-actions">
                <text class="kv-label" data-set-progress>{{ progress(set) }}</text>
                <WikiLink :href="baseHref" class="btn btn-secondary btn-sm">← 返回全部{{ title }}</WikiLink>
              </view>
            </view>
          </view>
        </article>
        <view class="section-head"><h2 class="section-title">套组成员一览</h2><text class="portal-count-pill">{{ set.members.length }} 件</text></view>
        <view class="grid compact-grid" :class="{ 'furniture-grid': kind === 'furniture' }">
          <CatalogCard v-for="item in set.members" :key="item.id" :name="item.name" :icon="item.icon"
            :href="index.has(item.id) ? catalogEntryHref(kind, item.id, index.get(item.id)!) : undefined"
            :tier="itemQuality(members.get(item.id)?.decorQualityRank)?.tier"
            :tier-label="members.has(item.id) ? catalogCategory(members.get(item.id)!) : undefined">
            <template #actions><CollectButton :kind="kind" :id="item.id" /></template>
            <template #sub>
              <text v-for="tag in members.has(item.id) ? catalogTags(members.get(item.id)!) : []" :key="tag" class="tag tag-xs tag-blue">{{ tag }}</text>
            </template>
            <view v-if="members.get(item.id)?.mats?.length" class="mat-list">
              <text v-for="mat in members.get(item.id)?.mats" :key="mat.id" class="mat-pill mat-pill-sm">{{ mat.name }} ×{{ mat.qty }}</text>
            </view>
            <view class="card-source-line">获取 · {{ members.get(item.id)?.source || item.source || '待补录' }}</view>
          </CatalogCard>
        </view>
      </template>
    </view>
  </WikiShell>
</template>
