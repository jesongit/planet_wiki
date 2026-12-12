<script setup lang="ts">
import { useCatalogFeed } from "../shared/catalog-batch";
import { computed, getCurrentInstance, shallowRef, ref, watch } from "vue";
import { compareFilterOptions, noQualityLabel } from "../../../../src/lib/filter-config";
import { sections } from "../../../../src/lib/navigation";
import type { CatalogSource, SupplementalCatalogEntry, SupplementalCatalogKind } from "../../../../src/lib/supplemental-catalogs";
import { asset } from "../shared/assets";
import { loadVersionedData } from "../shared/data";
import { scrollToAnchor } from "../shared/links";
import { facetMatches } from "../shared/filters";
import { matchesTerms, searchTerms } from "../shared/search";
import CatalogCard from "./CatalogCard.vue";
import WikiButton from "./WikiButton.vue";
import WikiImage from "./WikiImage.vue";
import CatalogFilters from "./CatalogFilters.vue";
import CatalogPrice from "./CatalogPrice.vue";
import CollectButton from "./CollectButton.vue";
import WikiLink from "./WikiLink.vue";
import WikiPager from "./WikiPager.vue";
import WikiShell from "./WikiShell.vue";
import { isCollected } from "../shared/journal";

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
const rows = shallowRef<Entry[]>([]);
const keyword = ref("");
const filters = ref<Record<string, string>>({});
const page = ref(1);
const status = ref("");
const open = ref(new Set<string>());
function toggleRewards(anchor: string) {
  if (!open.value.delete(anchor)) open.value.add(anchor);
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
const tracksCollection = computed(() => ["actions", "design-cards", "titles"].includes(props.kind));
const results = computed(() => {
  const terms = searchTerms(keyword.value);
  const [field, dir] = (filters.value.sort ?? "").split(":");
  const direction = dir === "desc" ? -1 : 1;
  const matched = rows.value.filter(row => facetMatches(filters.value.category, row.category)
    && facetMatches(filters.value.planting, row.planting)
    && facetMatches(filters.value.quality, row.quality?.label)
    && facetMatches(filters.value.set, printSet(row))
    && (!filters.value.collect || facetMatches(filters.value.collect, isCollected(props.kind, row.id) ? "done" : "missing"))
    && (!terms.length || matchesTerms(terms, row.id, row.itemId, row.offerId, row.name, row.en, row.tag, row.category, row.desc, row.source, row.group, row.relatedLabel,
      ...row.sources?.map(source => source.text) ?? [], ...row.rewards?.map(reward => reward.name) ?? [])));
  if (field === "name") matched.sort((a, b) => direction * a.name.localeCompare(b.name, "zh-CN"));
  if (field === "quality") matched.sort((a, b) => -direction * compareFilterOptions(filterKind.value, "quality",
    a.quality?.label ?? noQualityLabel, b.quality?.label ?? noQualityLabel));
  if (field === "price") matched.sort((a, b) => direction * ((a.price ?? 0) - (b.price ?? 0)));
  if (field === "missing") matched.sort((a, b) => direction * (Number(isCollected(props.kind, a.id)) - Number(isCollected(props.kind, b.id))));
  return matched;
});
const pages = computed(() => Math.max(1, Math.ceil(results.value.length / size.value)));
watch(pages, total => { if (page.value > total) page.value = total; }, { flush: "sync" });
const { rendered, afterRender, mobile, locate } = useCatalogFeed(props.kind, results, page, size, [keyword, filters, () => props.kind]);
watch([keyword, filters], () => { page.value = 1; }, { flush: "sync" });

watch(() => props.kind, async kind => {
  if (!kind) return;
  status.value = "正在读取图鉴…";
  keyword.value = props.query ?? "";
  open.value.clear();
  rows.value = await loadVersionedData<Entry[]>(kind).catch(() => {
    status.value = "图鉴加载失败";
    return [];
  });
  // 旧版的头像图鉴缓存带有已下线的领取说明。
  if (kind === "avatars") rows.value = rows.value.map(row => row.source?.startsWith("国服平台专属头像")
    ? { ...row, source: "国服平台专属头像" } : row);
  if (rows.value.length) status.value = "";
  const index = results.value.findIndex(row => row.anchor === props.anchor || Boolean(props.anchor && row.anchors?.includes(props.anchor)));
  if (index >= 0) {
    const row = results.value[index];
    locate(index);
    open.value.add(row.anchor);
    afterRender(() => scrollToAnchor(cardId(row.anchor), owner));
  }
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
              :href="item.relatedHref" class="tag tag-xs tag-green tag-link catalog-source-tag">{{ item.relatedLabel }}</WikiLink>
            <WikiLink v-for="source in item.sources" :key="source.text" :href="source.href" class="tag tag-xs tag-green catalog-source-tag"
              :class="{ 'tag-link': source.href }">{{ source.text }}</WikiLink>
            <span v-if="kind === 'actions' && !item.sources?.length" class="tag tag-xs">获取方式待确认</span>
          </template>
          <template v-if="tracksCollection" #head-right><div class="entry-actions is-inline"><CollectButton :kind="kind" :id="item.id" /></div></template>
          <p v-if="item.desc" class="catalog-description">{{ item.desc }}</p>
          <template v-if="item.rewards">
            <view v-if="item.rewards.length" class="catalog-rewards">
              <WikiButton type="button" class="catalog-reward-toggle" :aria-expanded="open.has(item.anchor)" @click="toggleRewards(item.anchor)">
                {{ open.has(item.anchor) ? '▾' : '▸' }} {{ item.choiceCount ? `可自选 ${item.choiceCount} 项` : '可能开出的物品' }}（{{ item.rewards.length }} 个选项）
              </WikiButton>
              <view v-if="open.has(item.anchor)" class="mat-list">
                <view v-for="reward in item.rewards" :key="reward.id" class="mat-pill mat-pill-sm">
                  <WikiImage loading="lazy" v-if="reward.icon" class="pill-icon" :src="asset(reward.icon)" alt="" mode="aspectFit" />
                  {{ reward.name }} <strong>×{{ reward.qty }}</strong>
                </view>
              </view>
            </view>
            <p v-else class="catalog-source">奖池内容待确认</p>
          </template>
          <view v-for="anchor in item.anchors?.slice(1)" :id="cardId(anchor)" :key="anchor" class="supplemental-anchor" aria-hidden="true" />
        </CatalogCard>
      </div>
      <WikiPager v-if="!mobile" :page="page" :pages="pages" :total="results.length" @change="go" />
  </WikiShell>
</template>

<style scoped>
.supplemental-grid :deep(.card-sub-tags .catalog-source-tag.tag) { white-space: normal; overflow-wrap: anywhere; }
.supplemental-grid :deep(.card) { position: relative; }
.supplemental-anchor { position: absolute; top: 0; }
.catalog-description, .catalog-source { margin: 6px 0 0; color: var(--ink-2); font-size: 12px; overflow-wrap: anywhere; white-space: pre-line; }
.catalog-source { color: var(--ink-3); }
.catalog-rewards { margin-top: 8px; color: var(--ink-2); font-size: 12px; }
.catalog-reward-toggle { margin: 0; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
</style>
