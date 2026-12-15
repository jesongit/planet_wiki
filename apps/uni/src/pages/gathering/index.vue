<script setup lang="ts">
import { useCatalogFeed } from "../../shared/catalog-batch";
import WikiButton from "../../components/WikiButton.vue";
import { computed, getCurrentInstance, shallowRef, ref, watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import CatalogFilters from "../../components/CatalogFilters.vue";
import { catalogPageSize, compareCatalogNames } from "../../../../../src/lib/catalog-page";
import { compareFilterOptions } from "../../../../../src/lib/filter-config";
import CodexFacts from "../../components/CodexFacts.vue";
import CatalogCard from "../../components/CatalogCard.vue";
import CollectButton from "../../components/CollectButton.vue";
import ItemUsesButton from "../../components/ItemUsesButton.vue";
import ItemUsesDialog from "../../components/ItemUsesDialog.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiPager from "../../components/WikiPager.vue";
import WikiShell from "../../components/WikiShell.vue";
import { loadVersionedData } from "../../shared/data";
import type { GardeningData, GatheringItem } from "../../shared/gardening";
import { isCollected } from "../../shared/journal";
import { hasItemUses, useItemId } from "../../shared/item-uses";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";
import { facetMatches } from "../../shared/filters";
import { matchesTerms, searchTerms } from "../../shared/search";

const owner = getCurrentInstance()?.proxy;
const majorByCategory: Record<string, string> = { 树木: "环境植物", 灌木: "环境植物", 野草: "采摘材料", 野果与蘑菇: "采摘材料" };
const areas = ["禾夏", "塔法", "星屿"];
const items = shallowRef<(GatheringItem & { major: string; regions: string[] })[]>();
const all = ref(false);
const failed = ref(false);
const keyword = ref("");
const useId = ref(0);
const shareUseId = ref(0);
watch(useId, id => { shareUseId.value = hasItemUses(id) ? id : 0; }, { flush: "sync" });
const filters = ref<Record<string, string>>({});
const page = ref(1);
const openFacts = ref<number>();
const title = computed(() => all.value ? "野外采集大全" : "其他图鉴");
const kind = (item: GatheringItem) => item.inCodex ? "codex" : "gathering";
const alias = (item: GatheringItem) => ({ kind: item.inCodex ? "gathering" : "codex", id: item.id });
const marked = (item: GatheringItem) => isCollected("codex", item.id) || isCollected("gathering", item.id);
const scope = computed(() => items.value?.filter(item => item.inCodex) ?? []);
const cards = computed(() => items.value?.map(item => ({
  major: item.major, category: item.category, quality: item.quality?.label,
  region: item.regions.join("、"),
})) ?? []);
const iconTier = (item: GatheringItem) => item.quality?.tier ?? (/矿|宝石/.test(item.category) ? "purple" : /果|海/.test(item.category) ? "gold" : "green");
const markedCount = computed(() => scope.value.filter(marked).length);
const results = computed(() => {
  const terms = searchTerms(keyword.value);
  const rows = items.value?.filter(item =>
    facetMatches(filters.value.major, item.major) &&
    facetMatches(filters.value.category, item.category) &&
    facetMatches(filters.value.region, item.regions) &&
    (!filters.value.collect || facetMatches(filters.value.collect, marked(item) ? "done" : "missing")) &&
    matchesTerms(terms, item.name, item.en, item.id, item.tag, item.category, item.major, item.source, item.desc)) ?? [];
  const [field, dir] = (filters.value.sort ?? "").split(":");
  const direction = dir === "desc" ? -1 : 1;
  if (field === "name") rows.sort((a, b) => direction * compareCatalogNames(a.name, b.name));
  if (field === "quality") rows.sort((a, b) => -direction * compareFilterOptions("gathering", "quality", a.quality?.label ?? "", b.quality?.label ?? ""));
  if (field === "missing") rows.sort((a, b) => direction * (Number(marked(a)) - Number(marked(b))));
  return rows;
});
const pages = computed(() => Math.ceil(results.value.length / catalogPageSize));
watch(pages, count => { page.value = Math.min(page.value, Math.max(1, count)); });
const { rendered, afterRender, mobile, locate } = useCatalogFeed("gathering", results, page, catalogPageSize, [keyword, filters]);
watch([keyword, filters], () => { page.value = 1; }, { flush: "sync" });

onLoad(options => {
  const { q, view, anchor, tool, id } = pageOptions(options);
  if (tool === "uses") useId.value = useItemId(id);
  keyword.value = q ?? "";
  all.value = view === "all";
  uni.setNavigationBarTitle({ title: title.value });
  loadVersionedData<GardeningData>("gardening").then(data => {
    items.value = data.gathering.map(item => {
      const text = [item.name, item.source, item.desc].join(" ");
      const regions = areas.filter(area => text.includes(area));
      return {
        ...item,
        major: majorByCategory[item.category] ?? "杂物",
        regions: regions.length ? regions : ["未注明地区"],
      };
    });
    if (anchor) {
      const index = results.value.findIndex(item => "gather-" + item.id === anchor);
      locate(index);
      afterRender(() => scrollToAnchor(anchor, owner));
    }
  }, () => { failed.value = true; });
});

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

function shareOptions() {
  return {
    path: "/pages/gathering/index", title: title.value,
    query: {
      view: all.value ? "all" : undefined,
      tool: useId.value ? "uses" : undefined,
      id: useId.value && shareUseId.value > 0 ? shareUseId.value : undefined,
    },
  };
}
onShareAppMessage(() => shareCard(shareOptions()));
onShareTimeline(() => shareTimeline(shareOptions()));
// #endif
</script>

<template>
  <WikiShell active="/gathering/" codex>
      <h1 class="sr-only">{{ title }}</h1>
      <CatalogFilters v-model:query="keyword" v-model:values="filters" kind="gathering" :cards="cards" :total="cards.length" :shown="results.length">
        <template #tools>
          <WikiButton class="filter-quick-link" aria-haspopup="dialog" @click="useId = -1">物品用途</WikiButton>
        </template>
        <template #extra>
          <WikiLink :href="all ? '/gathering/' : '/gathering/all/'" class="filter-quick-link">{{ all ? "其他图鉴" : "野外采集大全" }} →</WikiLink>
          <text v-if="items" class="wiki-muted">图鉴进度 {{ markedCount }} / {{ scope.length }}</text>
        </template>
        <WikiPager v-if="!mobile" :page="page" :pages="pages" :total="results.length" top @change="page = $event" />
      </CatalogFilters>
      <text v-if="!items" class="wiki-muted" role="status">{{ failed ? "采集数据加载失败" : "正在读取采集图鉴…" }}</text>
      <view class="grid compact-grid catalog-list">
        <CatalogCard v-for="item in rendered" :id="'gather-' + item.id" :key="item.id"
          :name="item.name" :icon="item.icon" :tier="iconTier(item)" :tier-label="item.major">
          <template #sub>
            <text class="tag tag-xs tag-green">{{ item.category }}</text>
          </template>
          <template #head-right><view class="entry-actions is-inline">
            <WikiButton v-if="item.codexFacts" class="filter-quick-link catalog-mobile" :aria-expanded="openFacts === item.id"
              @click="openFacts = openFacts === item.id ? undefined : item.id">拾光收藏</WikiButton>
            <ItemUsesButton :id="item.id" @open="useId = $event" />
            <CollectButton :kind="kind(item)" :id="item.id" :alias="alias(item)" /></view></template>
          <p v-if="item.source || item.desc" class="card-source-line">{{ item.source || item.desc }}</p>
          <div v-if="item.codexFacts && openFacts !== item.id && (item.codexFacts.suite || item.codexFacts.activity || (item.major !== '采摘材料' && item.codexFacts.points !== undefined))" class="gathering-facts">
            <div class="card-meta">
              <span v-if="item.major !== '采摘材料' && item.codexFacts.points !== undefined" class="tag tag-xs tag-gold">收藏积分 {{ item.codexFacts.points }}</span>
              <span v-if="item.codexFacts.suite" class="tag tag-xs tag-purple">{{ item.codexFacts.suite.name }}</span>
              <span v-if="item.codexFacts.activity" class="tag tag-xs tag-blue">{{ item.codexFacts.activity }}</span>
            </div>
          </div>
          <CodexFacts v-if="item.codexFacts && openFacts === item.id" :facts="item.codexFacts" />
        </CatalogCard>
      </view>
      <WikiPager v-if="!mobile" :page="page" :pages="pages" :total="results.length" @change="page = $event" />
      <ItemUsesDialog v-if="useId" :id="useId" @result="shareUseId = $event" @close="useId = 0" />
  </WikiShell>
</template>

<style scoped>
.gathering-facts { display: grid; margin: 4px 0; gap: 2px; color: var(--ink); font-size: 12px; }
</style>
