<script setup lang="ts">
import { computed, getCurrentInstance, ref, watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
// #ifdef H5
import CatalogFilters from "../../components/CatalogFilters.vue";
// #endif
import { catalogPageSize, compareCatalogNames } from "../../../../../src/lib/catalog-page";
import { compareFilterOptions } from "../../../../../src/lib/filter-config";
import CodexFacts from "../../components/CodexFacts.vue";
import CatalogCard from "../../components/CatalogCard.vue";
import CollectButton from "../../components/CollectButton.vue";
import FilterPicker from "../../components/FilterPicker.vue";
import SearchField from "../../components/SearchField.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiPager from "../../components/WikiPager.vue";
import WikiShell from "../../components/WikiShell.vue";
import { uniqueOptions } from "../../shared/catalog";
import { loadVersionedData } from "../../shared/data";
import type { GardeningData, GatheringItem } from "../../shared/gardening";
import { isCollected } from "../../shared/journal";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";
import { facetMatches } from "../../shared/filters";
import { matchesTerms, searchTerms } from "../../shared/search";

const owner = getCurrentInstance()?.proxy;
const majorByCategory: Record<string, string> = { 树木: "环境植物", 灌木: "环境植物", 野草: "采摘材料", 野果与蘑菇: "采摘材料" };
const areas = ["禾夏", "塔法", "星屿"];
const orders = ["默认", "名称", "品质", "收藏状态"];
const items = ref<(GatheringItem & { major: string; regions: string[]; sources: string[] })[]>();
const all = ref(false);
const failed = ref(false);
const keyword = ref("");
const draft = ref(keyword.value);
const major = ref("");
const category = ref("");
const region = ref("");
const source = ref("");
const collection = ref("");
const filters = ref<Record<string, string>>({});
const order = ref(0);
const page = ref(1);
const openFacts = ref<number>();
const title = computed(() => all.value ? "野外采集大全" : "其他图鉴");
const kind = (item: GatheringItem) => item.inCodex ? "codex" : "gathering";
const alias = (item: GatheringItem) => ({ kind: item.inCodex ? "gathering" : "codex", id: item.id });
const marked = (item: GatheringItem) => isCollected("codex", item.id) || isCollected("gathering", item.id);
const scope = computed(() => items.value?.filter(item => item.inCodex) ?? []);
const cards = computed(() => items.value?.map(item => ({ major: item.major, category: item.category, quality: item.quality?.label })) ?? []);
const iconTier = (item: GatheringItem) => item.quality?.tier ?? (/矿|宝石/.test(item.category) ? "purple" : /果|海/.test(item.category) ? "gold" : "green");
const choices = computed(() => ({
  major: uniqueOptions((items.value ?? []).map(item => item.major)),
  category: uniqueOptions((items.value ?? []).map(item => item.category)),
  regions: uniqueOptions((items.value ?? []).flatMap(item => item.regions)),
  sources: uniqueOptions((items.value ?? []).flatMap(item => item.sources)),
}));
const results = computed(() => {
  const terms = searchTerms(keyword.value);
  const rows = items.value?.filter(item =>
    (!major.value || item.major === major.value) &&
    (!category.value || item.category === category.value) &&
    (!region.value || item.regions.includes(region.value)) &&
    (!source.value || item.sources.includes(source.value)) &&
    (!collection.value || marked(item) === (collection.value === "已收集")) &&
    facetMatches(filters.value.major, item.major) &&
    facetMatches(filters.value.category, item.category) &&
    facetMatches(filters.value.collect, marked(item) ? "done" : "missing") &&
    matchesTerms(terms, item.name, item.en, item.id, item.tag, item.category, item.major, item.source, item.desc)) ?? [];
  if (order.value === 1) rows.sort((a, b) => compareCatalogNames(a.name, b.name));
  if (order.value === 2) rows.sort((a, b) => compareFilterOptions("gathering", "quality", a.quality?.label ?? "", b.quality?.label ?? ""));
  if (order.value === 3) rows.sort((a, b) => Number(marked(a)) - Number(marked(b)));
  const [field, dir] = (filters.value.sort ?? "").split(":");
  const direction = dir === "desc" ? -1 : 1;
  if (field === "name") rows.sort((a, b) => direction * compareCatalogNames(a.name, b.name));
  if (field === "quality") rows.sort((a, b) => -direction * compareFilterOptions("gathering", "quality", a.quality?.label ?? "", b.quality?.label ?? ""));
  if (field === "missing") rows.sort((a, b) => direction * (Number(marked(a)) - Number(marked(b))));
  return rows;
});
const pages = computed(() => Math.ceil(results.value.length / catalogPageSize));
const visible = computed(() => results.value.slice((page.value - 1) * catalogPageSize, page.value * catalogPageSize));
watch([keyword, major, category, region, source, collection, order, filters], () => { page.value = 1; }, { flush: "sync" });

onLoad(options => {
  const { q, view, anchor } = pageOptions(options);
  draft.value = keyword.value = q ?? "";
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
        sources: item.source ? item.source.split(/[；;]/).map(part => part.trim()) : ["未注明来源"],
      };
    });
    if (anchor) {
      const index = results.value.findIndex(item => "gather-" + item.id === anchor);
      if (index >= 0) page.value = Math.floor(index / catalogPageSize) + 1;
      scrollToAnchor(anchor, owner);
    }
  }, () => { failed.value = true; });
});
</script>

<template>
  <WikiShell active="/gathering/" codex>
      <!-- #ifdef H5 -->
      <h1 class="sr-only">{{ title }}</h1>
      <CatalogFilters v-model:query="keyword" v-model:values="filters" kind="gathering" :cards="cards" :total="cards.length" :shown="results.length">
        <WikiPager :page="page" :pages="pages" :total="results.length" top @change="page = $event" />
      </CatalogFilters>
      <!-- #endif -->
      <!-- #ifndef H5 -->
      <view class="filter-bar wiki-stack">
        <text class="page-title wiki-title" role="heading" aria-level="1">{{ title }}</text>
        <view class="wiki-row">
          <WikiLink :href="all ? '/gathering/' : '/gathering/all/'" class="wiki-link">{{ all ? "其他图鉴" : "野外采集大全" }} →</WikiLink>
          <text v-if="items" class="wiki-muted">图鉴进度 {{ scope.filter(marked).length }} / {{ scope.length }}</text>
        </view>
        <SearchField v-model="draft" input-class="wiki-input input-box" label="搜索采集物"
          placeholder="搜索采集物名称、分类、地区或来源" @submit="keyword = $event" />
        <view class="wiki-row">
          <FilterPicker v-model="major" label="大类" :options="choices.major" />
          <FilterPicker v-model="category" label="分类" :options="choices.category" />
          <FilterPicker v-model="region" label="地区" :options="choices.regions" />
          <FilterPicker v-model="source" label="来源" :options="choices.sources" />
          <FilterPicker v-model="collection" label="收藏" :options="['已收集', '未收集']" />
          <picker :range="orders" :value="order" @change="order = Number($event.detail.value)">
            <view class="wiki-button chip">排序 · {{ orders[order] }}</view>
          </picker>
        </view>
        <WikiPager :page="page" :pages="pages" :total="results.length" top @change="page = $event" />
      </view>
      <!-- #endif -->
      <text v-if="!items" class="wiki-muted" role="status">{{ failed ? "采集数据加载失败" : "正在读取采集图鉴…" }}</text>
      <view class="grid compact-grid">
        <CatalogCard v-for="item in visible" :id="'gather-' + item.id" :key="item.id"
          :name="item.name" :icon="item.icon" :tier="iconTier(item)" :tier-label="item.major">
          <template #sub><text class="tag tag-xs tag-green">{{ item.category }}</text></template>
          <template #head-right><view class="entry-actions is-inline"><CollectButton :kind="kind(item)" :id="item.id" :alias="alias(item)" /></view></template>
          <p v-if="item.source || item.desc" class="card-source-line">{{ item.source || item.desc }}</p>
          <!-- #ifdef H5 -->
          <div v-if="item.codexFacts && (item.codexFacts.suite || item.codexFacts.activity || (item.major !== '采摘材料' && item.codexFacts.points !== undefined))" class="gathering-facts">
            <div class="card-meta">
              <span v-if="item.major !== '采摘材料' && item.codexFacts.points !== undefined" class="tag tag-xs tag-gold">收藏积分 {{ item.codexFacts.points }}</span>
              <span v-if="item.codexFacts.suite" class="tag tag-xs tag-purple">{{ item.codexFacts.suite.name }}</span>
              <span v-if="item.codexFacts.activity" class="tag tag-xs tag-blue">{{ item.codexFacts.activity }}</span>
            </div>
          </div>
          <!-- #endif -->
          <!-- #ifndef H5 -->
          <button v-if="item.codexFacts" class="filter-quick-link" type="button" :aria-expanded="openFacts === item.id"
            @click="openFacts = openFacts === item.id ? undefined : item.id">拾光收藏</button>
          <CodexFacts v-if="item.codexFacts && openFacts === item.id" :facts="item.codexFacts" />
          <!-- #endif -->
        </CatalogCard>
      </view>
      <WikiPager :page="page" :pages="pages" :total="results.length" @change="page = $event" />
  </WikiShell>
</template>

<style scoped>
.gathering-facts { display: grid; margin: 4px 0; gap: 2px; color: var(--ink); font-size: 12px; }
</style>
