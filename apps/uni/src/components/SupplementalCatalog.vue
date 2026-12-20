<script setup lang="ts">
import { useCatalogFeed } from "../shared/catalog-batch";
import { computed, getCurrentInstance, shallowRef, ref, watch } from "vue";
import { compareFilterOptions, noQualityLabel } from "../../../../src/lib/filter-config";
import { sections } from "../../../../src/lib/navigation";
import { supplementalAlias, type CatalogSource, type SupplementalCatalogEntry, type SupplementalCatalogKind } from "../../../../src/lib/supplemental-catalogs";
import { asset } from "../shared/assets";
import { loadVersionedData } from "../shared/data";
import { scrollToAnchor } from "../shared/links";
import { facetMatches } from "../shared/filters";
import { matchesTerms, searchTerms } from "../shared/search";
import CatalogCard from "./CatalogCard.vue";
import WikiDialog from "./WikiDialog.vue";
import WikiButton from "./WikiButton.vue";
import WikiImage from "./WikiImage.vue";
import CatalogFilters from "./CatalogFilters.vue";
import CatalogPrice from "./CatalogPrice.vue";
import CollectButton from "./CollectButton.vue";
import WikiLink from "./WikiLink.vue";
import WikiPager from "./WikiPager.vue";
import WikiShell from "./WikiShell.vue";
import { itemMark, marked, toggleMark, type ItemMark } from "../shared/item-collection";

interface Entry extends SupplementalCatalogEntry {
  anchor: string;
  anchors?: string[];
  offerId?: number;
  price?: number;
  currency?: "街乐果冻" | "足迹";
  tag?: string;
  channel?: string;
  sources?: CatalogSource[];
  quality?: { tier: string; label: string };
}

type CatalogKind = SupplementalCatalogKind | "actions" | "bazaar-shop" | "design-cards" | "loomix-shopping";
const props = defineProps<{ kind: CatalogKind; query?: string; anchor?: string }>();
const owner = getCurrentInstance()?.proxy;
function withMark(kind: CatalogKind, row: Entry) {
  // 路面与印花按解锁物品关联，同一套印花共用一个标记。
  const mark: ItemMark = kind === "ground-designs" && row.itemId ? itemMark(row.itemId)
    : kind === "bazaar-shop" || kind === "loomix-shopping" || kind === "entertainment" ? itemMark(Number(row.id))
    : { kind, id: row.id };
  return { ...row, mark, rewards: row.rewards?.map(reward => ({ ...reward, mark: itemMark(reward.id) })) };
}
const rows = shallowRef<ReturnType<typeof withMark>[]>([]);
const keyword = ref("");
const filters = ref<Record<string, string>>({});
const page = ref(1);
const status = ref("");
const rewardBox = shallowRef<ReturnType<typeof withMark>>();
function rewardLabel(item: Entry) {
  const label = item.choiceCount ? `可自选 ${item.choiceCount} 项` : '可能开出的物品';
  return `${label}（${item.rewards?.length ?? 0} 个选项）`;
}
const size = computed(() => {
  // #ifdef H5
  if (props.kind === "gift-boxes") return Math.max(48, rows.value.length);
  // #endif
  return 48;
});
const href = computed(() => "/" + props.kind + "/");
const filterKind = computed(() => props.kind === "loomix-shopping" ? "tv-shopping" : props.kind);
const printSet = (row: Entry) => row.category === "印花" ? row.group : undefined;
const cards = computed(() => rows.value.map(row => ({
  category: row.category, planting: row.planting, set: printSet(row), quality: row.quality?.label,
})));
const title = computed(() => sections.find(([, path]) => path === href.value)?.[0]);
function cardId(anchor: string) {
  // #ifdef H5
  return anchor;
  // #endif
  // #ifndef H5
  return encodeURIComponent(anchor).replace(/%/g, "_");
  // #endif
}
const results = computed(() => {
  const terms = searchTerms(keyword.value);
  const [field, dir] = (filters.value.sort ?? "").split(":");
  const direction = dir === "desc" ? -1 : 1;
  const matched = rows.value.filter(row => facetMatches(filters.value.category, row.category)
    && facetMatches(filters.value.planting, row.planting)
    && facetMatches(filters.value.quality, row.quality?.label)
    && facetMatches(filters.value.set, printSet(row))
    && (!filters.value.collect || facetMatches(filters.value.collect, marked(row.mark) ? "done" : "missing"))
    && (!terms.length || matchesTerms(terms, row.id, row.itemId, row.offerId, row.name, row.en, row.tag, row.category, row.desc, row.source, row.group, row.relatedLabel,
      supplementalAlias(props.kind, row.id, row.name), ...row.sources?.map(source => source.text) ?? [], ...row.rewards?.map(reward => reward.name) ?? [])));
  if (field === "name") matched.sort((a, b) => direction * a.name.localeCompare(b.name, "zh-CN"));
  if (field === "quality") matched.sort((a, b) => -direction * compareFilterOptions(filterKind.value, "quality",
    a.quality?.label ?? noQualityLabel, b.quality?.label ?? noQualityLabel));
  if (field === "price") matched.sort((a, b) => direction * ((a.price ?? 0) - (b.price ?? 0)));
  if (field === "missing") matched.sort((a, b) => direction * (Number(marked(a.mark)) - Number(marked(b.mark))));
  return matched;
});
const pages = computed(() => Math.max(1, Math.ceil(results.value.length / size.value)));
watch(pages, total => { if (page.value > total) page.value = total; }, { flush: "sync" });
const { rendered, afterRender, mobile, locate } = useCatalogFeed(props.kind, results, page, size, [keyword, filters, () => props.kind]);
watch([keyword, filters], () => { page.value = 1; }, { flush: "sync" });

function locateAnchor(anchor?: string, alreadyRendered = false) {
  if (!anchor) return;
  const index = results.value.findIndex(row => row.anchor === anchor || row.anchors?.includes(anchor));
  if (index < 0) return;
  const row = results.value[index];
  if (!alreadyRendered) locate(index);
  const scroll = () => scrollToAnchor(cardId(row.anchor), owner);
  // #ifdef H5
  // 历史导航可能恢复到短列表底部，先让触底追加的批次完成布局，再定位一次。
  if (typeof window !== "undefined" && window.requestAnimationFrame) {
    cancelAnchor();
    anchorFrame = window.requestAnimationFrame(() => {
      anchorFrame = window.requestAnimationFrame(scroll);
    });
    return;
  }
  // #endif
  afterRender(scroll);
}

let pendingAnchor = props.anchor;
// #ifdef H5
import { onActivated, onDeactivated, onMounted, onUnmounted } from "vue";
import { pageOptions } from "../shared/routes";
let anchorFrame = 0;
function cancelAnchor() {
  if (anchorFrame) window.cancelAnimationFrame(anchorFrame);
  anchorFrame = 0;
}
// 同页修改片段可能复用缓存组件。已渲染的卡片只定位，保留已追加的批次。
function syncHash() {
  cancelAnchor();
  if (location.pathname.replace(/\/$/, "") + "/" !== href.value) return;
  pendingAnchor = pageOptions().anchor;
  if (pendingAnchor) locateAnchor(pendingAnchor, !!document.getElementById(pendingAnchor));
}
function listenHash() { window.addEventListener("hashchange", syncHash); }
function stopHash() {
  cancelAnchor();
  window.removeEventListener("hashchange", syncHash);
}
onMounted(listenHash);
onActivated(listenHash);
onDeactivated(stopHash);
onUnmounted(stopHash);
// #endif

watch(() => props.kind, async kind => {
  if (!kind) return;
  status.value = "正在读取图鉴…";
  keyword.value = props.query ?? "";
  filters.value = {};
  rewardBox.value = undefined;
  const data = await loadVersionedData<Entry[]>(kind).catch(() => {
    status.value = "图鉴加载失败";
    return [];
  });
  rows.value = data.map(row => withMark(kind, row));
  // 旧版的头像图鉴缓存带有已下线的领取说明。
  if (kind === "avatars") rows.value = rows.value.map(row => row.source?.startsWith("国服平台专属头像")
    ? { ...row, source: "国服平台专属头像" } : row);
  if (rows.value.length) status.value = "";
  locateAnchor(pendingAnchor);
}, { immediate: true });

function go(next: number) {
  page.value = next;
  scrollToAnchor("supplemental-filters", owner);
}
</script>

<template>
  <WikiShell :active="href">
      <h1 class="sr-only">{{ title }}</h1>
      <CatalogFilters id="supplemental-filters" v-model:query="keyword" v-model:values="filters"
        :kind="filterKind" :cards="cards" :total="rows.length" :shown="results.length">
        <WikiPager v-if="!mobile" :page="page" :pages="pages" :total="results.length" top @change="go" />
      </CatalogFilters>
      <p v-if="status" class="wiki-muted">{{ status }}</p>
      <div class="grid compact-grid supplemental-grid">
        <CatalogCard v-for="item in rendered" :id="cardId(item.anchor)" :key="item.anchor" :name="item.name" :icon="item.icon"
          :tier="item.quality?.tier" :tier-label="item.tag || (item.category !== title ? item.category : undefined)"
          :href="['design-cards', 'bazaar-shop'].includes(kind) ? item.relatedHref : undefined">
          <template #sub>
            <text v-if="item.quality" class="tag tag-xs catalog-mobile">{{ item.quality.label }}</text>
            <CatalogPrice v-if="item.price !== undefined" :value="item.price" :currency="item.currency" />
            <span v-if="item.channel" class="tag tag-xs tag-blue">{{ item.channel }}</span>
            <span v-if="item.price !== undefined || item.group" class="tag tag-xs tag-purple">{{ item.group || item.category }}</span>
            <span v-if="item.planting" class="tag tag-xs">{{ item.planting }}</span>
            <span v-if="kind === 'design-cards' && item.relatedLabel" class="tag tag-xs tag-blue">{{ item.relatedLabel }}</span>
            <span v-if="item.source" class="tag tag-xs tag-green catalog-source-tag">{{ item.source }}</span>
            <WikiLink v-if="item.relatedLabel && item.relatedHref && !['design-cards', 'bazaar-shop'].includes(kind)"
              :href="item.relatedHref" class="tag tag-xs tag-green tag-link catalog-source-tag"
              :class="{ 'entertainment-gift': kind === 'entertainment' }">{{ item.relatedLabel }}</WikiLink>
            <WikiLink v-for="source in item.sources" :key="source.text" :href="source.href" class="tag tag-xs tag-green catalog-source-tag"
              :class="{ 'tag-link': source.href }">{{ source.text }}</WikiLink>
            <span v-if="kind === 'actions' && !item.sources?.length" class="tag tag-xs">获取方式待确认</span>
          </template>
          <template v-if="kind !== 'gift-boxes'" #head-right>
            <view class="entry-actions is-inline"><CollectButton :kind="item.mark.kind" :id="item.mark.id" :alias="item.mark.alias" /></view>
          </template>
          <p v-if="item.desc" class="catalog-description">{{ item.desc }}</p>
          <template v-if="item.rewards">
            <WikiButton v-if="item.rewards.length" type="button" class="catalog-reward-toggle" aria-haspopup="dialog"
              :title="item.name + ' · ' + rewardLabel(item)" @click="rewardBox = item">
              <text>{{ rewardLabel(item) }}</text><text class="catalog-reward-arrow" aria-hidden="true">›</text>
            </WikiButton>
            <p v-else class="catalog-source">奖池内容待确认</p>
          </template>
          <view v-for="anchor in item.anchors?.slice(1)" :id="cardId(anchor)" :key="anchor" class="supplemental-anchor" aria-hidden="true" />
        </CatalogCard>
      </div>
      <WikiPager v-if="!mobile" :page="page" :pages="pages" :total="results.length" @change="go" />
      <WikiDialog v-if="rewardBox" panel="gift-rewards" :title="rewardBox.name + ' · 礼包详情'" @close="rewardBox = undefined">
        <view class="catalog-rewards">
          <view class="journal-panel-header reward-header">
            <WikiImage v-if="rewardBox.icon" class="reward-box-icon" :src="asset(rewardBox.icon)" alt="" mode="aspectFit" />
            <view class="reward-heading">
              <strong>{{ rewardBox.name }}</strong>
              <view class="wiki-muted">{{ rewardLabel(rewardBox) }}</view>
            </view>
            <WikiButton class="icon-btn" title="关闭礼包详情" aria-label="关闭礼包详情" @click="rewardBox = undefined">✕</WikiButton>
          </view>
          <view class="reward-grid">
            <button v-for="(reward, index) in rewardBox.rewards" :key="index" type="button" class="mat-pill mat-pill-sm reward-choice"
              :class="{ 'reward-selected': marked(reward.mark) }" :aria-pressed="marked(reward.mark)"
              :aria-label="(marked(reward.mark) ? '取消标记' : '标记') + reward.name" @click.stop="toggleMark(reward.mark)">
              <text class="reward-check" aria-hidden="true">{{ marked(reward.mark) ? '✓' : '' }}</text>
              <WikiImage loading="lazy" v-if="reward.icon" class="pill-icon" :src="asset(reward.icon)" alt="" mode="aspectFit" />
              <text>{{ reward.name }}</text> <strong class="reward-quantity">×{{ reward.qty }}</strong>
            </button>
          </view>
        </view>
      </WikiDialog>
  </WikiShell>
</template>

<style scoped>
.supplemental-grid :deep(.card-sub-tags .catalog-source-tag.tag) { white-space: normal; overflow-wrap: anywhere; }
.supplemental-grid :deep(.card-sub-tags .entertainment-gift.tag) { box-sizing: border-box; min-height: 26px; text-decoration: underline; text-underline-offset: 2px; }
.supplemental-grid :deep(.card) { position: relative; }
.supplemental-anchor { position: absolute; top: 0; }
/* #ifdef H5 */
/* 站内搜索使用 pushState，定位时卡片不一定匹配 :target。 */
.supplemental-grid :deep(.catalog-card), .supplemental-anchor { scroll-margin-top: 90px; }
/* #endif */
.catalog-description, .catalog-source { margin: 6px 0 0; color: var(--ink-2); font-size: 12px; overflow-wrap: anywhere; white-space: pre-line; }
.catalog-reward-toggle { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin: 8px 0 0; padding: 6px 10px; border: 0; border-radius: 10px; background: var(--paper-soft); color: var(--blue-ink); font-size: 12px; line-height: 1.4; text-align: left; cursor: pointer; }
.catalog-reward-toggle::after { border: 0; }
.catalog-reward-arrow { font-size: 18px; line-height: 1; }
.catalog-rewards { font-size: 12px; color: var(--ink-2); }
.reward-header { position: sticky; top: 0; z-index: 1; align-items: center; padding: 14px 16px; background: var(--paper-card); }
.reward-box-icon { width: 42px; height: 42px; flex: none; }
.reward-heading { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.reward-heading strong { font-size: 16px; color: var(--ink); }
.reward-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; padding: 14px; }
@media (max-width: 480px) { .reward-grid { grid-template-columns: minmax(0, 1fr); } }
.catalog-rewards .reward-choice { display: flex; align-items: center; justify-content: flex-start; gap: 6px; margin: 0; padding: 7px 8px; min-height: 40px; white-space: normal; overflow-wrap: anywhere; line-height: 1.4; font-size: 12px; color: var(--ink-2); cursor: pointer; border: 1px solid transparent; text-align: left; border-radius: 12px; }
.reward-quantity { margin-left: auto; white-space: nowrap; }
.reward-choice .pill-icon { flex: none; width: 26px; height: 26px; }
.reward-choice::after { border: 0; }
.reward-check { flex: none; width: 14px; height: 14px; border-radius: 50%; border: 1px solid currentColor; line-height: 14px; text-align: center; }
.catalog-rewards .reward-selected { background: #def4e7; border-color: #63af88; color: #185d40; }
.reward-selected .reward-check { background: #267851; border-color: #267851; color: white; }
.catalog-rewards .reward-selected .reward-quantity { color: inherit; }
</style>
