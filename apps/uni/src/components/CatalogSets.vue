<script setup lang="ts">
import { useMobileFeed } from "../shared/mobile-feed";
import { watch } from "vue";
import WikiButton from "./WikiButton.vue";
import WikiImage from "./WikiImage.vue";
import ZoomPhoto from "./ZoomPhoto.vue";
import { computed, shallowRef, ref } from "vue";
import { itemQuality } from "../../../../src/lib/catalog-quality";
import CatalogCard from "./CatalogCard.vue";
import CatalogItemSummary from "./CatalogItemSummary.vue";
import CollectButton from "./CollectButton.vue";
import WikiLink from "./WikiLink.vue";
import WikiShell from "./WikiShell.vue";
import { asset } from "../shared/assets";
import { catalogSetMembers, catalogTitles, type CatalogItem, type CatalogSet } from "../shared/catalog";
import { catalogError, loadVersionedData } from "../shared/data";
import { isCollected, toggleCatalogSet } from "../shared/journal";
import { matchesTerms, searchTerms } from "../shared/search";

const props = defineProps<{ kind: "furniture" | "appearance"; setId?: number }>();
const emit = defineEmits<{ resolved: [entry: CatalogSet] }>();
const { kind, setId } = props;
const title = kind === "furniture" ? "家具套组" : "服装套组";
const catalogHref = `/${kind}/`;
const baseHref = catalogHref + "sets/";
const detail = setId !== undefined;
type ExchangeSet = CatalogSet & { exchangePoolId?: number };
const sets = shallowRef<ExchangeSet[]>();
const members = shallowRef<ReturnType<typeof catalogSetMembers>>([]);
const indexFailed = ref("");
const setsError = ref("");
const status = ref<"loading" | "error" | "ready">("loading");
const set = computed(() => sets.value?.find(row => row.id === setId));
const keyword = ref("");
const searchable = computed(() => sets.value?.map(entry => ({ entry, names: entry.members.map(item => item.name) })) ?? []);
const matching = computed(() => {
  const terms = searchTerms(keyword.value);
  if (!terms.length) return sets.value ?? [];
  return searchable.value.filter(({ entry, names }) => matchesTerms(terms, entry.name, entry.en, entry.id, ...names))
    .map(({ entry }) => entry);
});

const pageSize = 12;
const limit = ref(pageSize);
const mobile = detail ? ref(false) : useMobileFeed(() => {
  if (limit.value < matching.value.length) limit.value += pageSize;
});
watch(keyword, () => { limit.value = pageSize; });
const visible = computed(() => mobile.value ? matching.value.slice(0, limit.value) : matching.value);

function collectionState(entry: CatalogSet) {
  return computed(() => {
    let count = 0;
    for (const item of entry.members) if (isCollected(kind, item.id)) count++;
    const total = entry.members.length;
    const all = total > 0 && count === total;
    return {
      all, progress: `已标记 ${count} / ${total}`,
      text: all ? "✓ 已全部标记" : "一键标记全部",
      label: entry.name + "：" + (all ? "已全部标记（点击取消）" : "一键标记全部"),
    };
  });
}
const states = new WeakMap<CatalogSet, ReturnType<typeof collectionState>>();
function stateFor(entry: CatalogSet) {
  if (!states.has(entry)) states.set(entry, collectionState(entry));
  return states.get(entry)!.value;
}
const rendered = computed(() => visible.value.map(entry => ({ ...entry, state: stateFor(entry) })));
const selectedState = computed(() => set.value && stateFor(set.value));

function markSet(entry: CatalogSet) {
  const { clear, changed } = toggleCatalogSet(kind, entry.members.map(item => item.id));
  const outside = Math.min(entry.outsideCount ?? 0, clear ? entry.members.length : changed);
  const title = (clear ? "已取消该套装的全部标记" : `已标记 ${changed} 件`) + (outside ? `（其中 ${outside} 件不计进度）` : "");
  uni.showToast({ title, icon: "none" });
}

async function loadIndex() {
  const entry = set.value;
  if (!entry) return;
  indexFailed.value = "";
  try {
    // 卡片所需的材料、获取方式、标签已随索引发布，无需逐个读取详情分片。
    const items = await loadVersionedData<CatalogItem[]>(kind === "furniture" ? "furnitureIndex" : "appearanceIndex");
    members.value = catalogSetMembers(kind, entry.members, items);
  } catch (error) {
    indexFailed.value = catalogError(error, "未能读取单品资料");
  }
}

async function load() {
  status.value = "loading";
  try {
    sets.value = await loadVersionedData<CatalogSet[]>(kind === "furniture" ? "furnitureSets" : "appearanceSets");
  } catch (error) {
    setsError.value = catalogError(error, "套装加载失败");
    status.value = "error";
    return;
  }
  status.value = "ready";
  if (detail && set.value) {
    // #ifdef MP-WEIXIN
    emit("resolved", set.value);
    // #endif
    members.value = catalogSetMembers(kind, set.value.members, []);
    uni.setNavigationBarTitle({ title: set.value.name + " · " + title });
    void loadIndex();
  }
}

load();
</script>

<template>
  <WikiShell :active="baseHref">
      <view v-if="!detail" class="inline-action-strip">
        <h1 class="sr-only">{{ title }}</h1>
        <input v-model="keyword" class="wiki-input" placeholder="搜索套装或单品名称" aria-label="搜索套装或单品名称" />
        <text v-if="sets" class="portal-count-pill">共 {{ matching.length }} 套{{ kind === 'furniture' ? '主题家具' : '风格服装' }}</text>
        <WikiLink :href="catalogHref" class="today-block-link catalog-mobile">← 返回{{ catalogTitles[kind] }}图鉴</WikiLink>
      </view>
      <text v-if="status === 'loading'" class="wiki-muted">正在读取套装…</text>
      <view v-else-if="status === 'error'" class="wiki-row"><text>{{ setsError }}</text><WikiButton class="wiki-button" @click="load">重试</WikiButton></view>
      <template v-else-if="!detail">
        <view class="grid" :class="kind === 'appearance' ? 'grid-4 suit-sets-grid' : 'furniture-sets-grid'">
          <CatalogCard v-for="entry in rendered" :key="entry.id" :name="entry.name" :cover="entry.icon || entry.iconBig" :suit="kind === 'appearance'"
            :tier="itemQuality(entry.decorQualityRank)?.tier"
            :class="{ 'suit-set-card': kind === 'appearance' }" :href="baseHref + entry.id + '/'" :sub="entry.en">
            <template #head-right><text class="tag tag-gold">{{ entry.members.length }} 件</text></template>
            <WikiLink v-if="entry.exchangePoolId" class="today-block-link" :href="'/guides/voyage/?pool=' + entry.exchangePoolId">星海唤舟 · 算补齐花费</WikiLink>
            <p v-if="entry.desc" class="card-desc">{{ entry.desc }}</p>
            <view class="card-actions set-collect">
              <text class="kv-label" data-set-progress>{{ entry.state.progress }}</text>
              <WikiButton type="button" class="btn btn-sm set-collect-btn" :class="entry.state.all ? 'btn-primary' : 'btn-secondary'"
                :aria-pressed="entry.state.all" :aria-label="entry.state.label" :title="entry.state.label" @click="markSet(entry)">
                {{ entry.state.text }}
              </WikiButton>
            </view>
          </CatalogCard>
        </view>
      </template>
      <text v-else-if="!set">未找到该套装</text>
      <template v-else-if="selectedState">
        <article class="detail-sheet set-hero-sheet">
          <view class="set-hero-grid" :class="{ 'is-suit-hero': kind === 'appearance' }">
            <view v-if="set.icon || set.iconBig" class="set-hero-cover" :class="{ 'is-suit': kind === 'appearance' }">
              <ZoomPhoto image-class="set-hero-image" :path="(set.icon || set.iconBig)!" :alt="set.name" />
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
                <text class="kv-label" data-set-progress>{{ selectedState.progress }}</text>
                <WikiLink :href="baseHref" class="btn btn-secondary btn-sm">← 返回全部{{ title }}</WikiLink>
                <WikiLink v-if="set.exchangePoolId" class="btn btn-secondary btn-sm" :href="'/guides/voyage/?pool=' + set.exchangePoolId">星海唤舟 · 算补齐花费</WikiLink>
                <WikiButton type="button" class="btn btn-sm set-collect-btn" :class="selectedState.all ? 'btn-primary' : 'btn-secondary'"
                  :aria-pressed="selectedState.all" :aria-label="selectedState.label" :title="selectedState.label" @click="markSet(set)">
                  {{ selectedState.text }}
                </WikiButton>
              </view>
            </view>

            <section v-if="set.frames?.length" class="detail-section set-hero-frames">
              <h3>实机动态展示帧（{{ set.frames.length }}）</h3>
              <div class="media-grid-2"><div v-for="(frame, index) in set.frames" :key="frame" class="media-card-img is-contain">
                <ZoomPhoto :path="frame" :alt="set.name + '展示 ' + (index + 1)" />
              </div></div>
            </section>
          </view>
        </article>
        <section class="wiki-section">
        <view class="section-head"><view class="section-title-group">
          <WikiImage class="official-star-bullet" :src="asset('official/star-brown.png')" alt="" mode="aspectFit" />
          <h2 class="section-title">套组成员一览</h2><text class="portal-count-pill">{{ set.members.length }} 件</text>
        </view></view>
        <view v-if="indexFailed" class="wiki-row"><text>{{ indexFailed }}</text><WikiButton class="wiki-button" @click="loadIndex">重试</WikiButton></view>
        <view class="grid compact-grid" :class="{ 'furniture-grid': kind === 'furniture' }">
          <CatalogCard v-for="item in members" :key="item.id" :name="item.name" :icon="item.icon"
            :href="item.href"
            :tier="item.tier"
            :tier-label="item.tierLabel">
            <template #actions><CollectButton :kind="kind" :id="item.id" /></template>
            <template #sub>
              <text v-for="tag in item.summary?.propertyTags" :key="tag.text" class="tag tag-xs" :class="tag.tone">{{ tag.text }}</text>
            </template>
            <CatalogItemSummary v-if="item.summary" :item="item.summary" :kind="kind" :fallback-source="item.source || '待补录'" />
            <view v-else class="card-source-line">获取 · {{ item.source || '待补录' }}</view>
          </CatalogCard>
        </view>
        </section>
      </template>
  </WikiShell>
</template>
