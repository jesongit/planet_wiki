<script setup lang="ts">
import { computed, ref } from "vue";
import CatalogCard from "./CatalogCard.vue";
import CollectButton from "./CollectButton.vue";
import WikiLink from "./WikiLink.vue";
import WikiShell from "./WikiShell.vue";
import { asset } from "../shared/assets";
import { catalogEntryHref, catalogOrder, catalogTitles, type CatalogItem, type CatalogKind, type CatalogSet } from "../shared/catalog";
import { loadVersionedData } from "../shared/data";
import { isCollected } from "../shared/journal";

const props = defineProps<{ kind: CatalogKind; setId?: number }>();
const { kind, setId } = props;
const title = catalogTitles[kind] + "套装";
const catalogHref = `/${kind}/`;
const baseHref = catalogHref + "sets/";
const detail = setId !== undefined;
const sets = ref<CatalogSet[]>();
const index = ref(new Map<number, number>());
const status = ref<"loading" | "error" | "ready">("loading");
const set = computed(() => sets.value?.find(row => row.id === setId));
const count = (entry: CatalogSet) => entry.members.filter(item => isCollected(kind, item.id)).length;
const progress = (entry: CatalogSet) => `${count(entry)} / ${entry.members.length} 已收集`;

async function load() {
  status.value = "loading";
  await Promise.all([
    loadVersionedData<CatalogSet[]>(kind === "furniture" ? "furnitureSets" : "appearanceSets"),
    detail ? loadVersionedData<CatalogItem[]>(kind === "furniture" ? "furnitureIndex" : "appearanceIndex") : Promise.resolve([]),
  ]).then(([entries, items]) => {
    sets.value = entries;
    index.value = new Map([...items].sort(catalogOrder).map((item, i) => [item.id, i]));
    status.value = "ready";
    if (set.value) uni.setNavigationBarTitle({ title: set.value.name + " · " + title });
  }, () => { status.value = "error"; });
}

load();
</script>

<template>
  <WikiShell :active="baseHref">
    <view class="wiki-stack">
      <WikiLink :href="detail ? baseHref : catalogHref" class="wiki-link">
        {{ detail ? '← 返回' + title : '← 返回' + catalogTitles[kind] + '图鉴' }}
      </WikiLink>
      <view v-if="!detail" class="detail-sheet">
        <text class="wiki-title" role="heading" aria-level="1">{{ title }}</text>
        <text v-if="sets" class="wiki-muted">共 {{ sets.length }} 个套装</text>
      </view>
      <text v-if="status === 'loading'" class="wiki-muted">正在读取套装…</text>
      <view v-else-if="status === 'error'" class="wiki-row"><text>套装加载失败</text><button class="wiki-button" @click="load">重试</button></view>
      <view v-else-if="!detail" class="grid compact-grid">
        <CatalogCard v-for="entry in sets" :key="entry.id" :name="entry.name" :cover="entry.iconBig || entry.icon" :suit="kind === 'appearance'"
          :href="baseHref + entry.id + '/'" :sub="progress(entry)">
          <view class="flat-bar"><view class="flat-bar-fill" :style="{ width: (entry.members.length ? count(entry) * 100 / entry.members.length : 0) + '%' }" /></view>
        </CatalogCard>
      </view>
      <text v-else-if="!set">未找到该套装</text>
      <template v-else>
        <view class="detail-sheet detail-hero-sheet set-hero-sheet wiki-stack">
          <view class="detail-hero-grid set-hero-grid">
            <view class="detail-hero-media"><view class="thumb-box thumb-xl"><image v-if="set.iconBig || set.icon" class="wiki-hero-image" :src="asset((set.iconBig || set.icon)!)" mode="aspectFit" /></view></view>
            <view class="detail-hero-info">
              <view class="detail-title-bar"><text class="detail-entry-title wiki-title" role="heading" aria-level="1">{{ set.name }}</text></view>
              <view v-if="set.en" class="wiki-muted">{{ set.en }}</view>
              <text class="wiki-muted">{{ progress(set) }}</text>
            </view>
          </view>
          <text v-if="set.desc" class="storybook-quote">{{ set.desc }}</text>
          <text v-if="set.source" class="wiki-muted">套装来源 · {{ set.source }}</text>
        </view>
        <view class="section-head"><h2 class="section-title">套装单品</h2></view>
        <view class="grid compact-grid">
          <CatalogCard v-for="item in set.members" :key="item.id" :name="item.name" :icon="item.icon"
            :href="index.has(item.id) ? catalogEntryHref(kind, item.id, index.get(item.id)!) : undefined" :sub="item.source">
            <template #actions><CollectButton :kind="kind" :id="item.id" /></template>
          </CatalogCard>
        </view>
      </template>
    </view>
  </WikiShell>
</template>
