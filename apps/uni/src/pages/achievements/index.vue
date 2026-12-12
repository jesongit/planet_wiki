<script setup lang="ts">
import { computed, getCurrentInstance, ref, watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { catalogPageSize } from "../../../../../src/lib/catalog-page";
// #ifdef H5
import CatalogCard from "../../components/CatalogCard.vue";
import CatalogFilters from "../../components/CatalogFilters.vue";
// #endif
import FilterPicker from "../../components/FilterPicker.vue";
import SearchField from "../../components/SearchField.vue";
import WikiPager from "../../components/WikiPager.vue";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";
import { loadVersionedData } from "../../shared/data";
import { isCollected, toggleAchievementTier } from "../../shared/journal";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";
import { facetMatches } from "../../shared/filters";
import { matchesTerms, searchTerms } from "../../shared/search";

interface Achievement {
  id: number; name: string; desc: string; major: string; minor: string; categoryKnown: boolean;
  tiers: { tier: number; target: number | string }[];
  tracker?: { goals: number[] };
}

const owner = getCurrentInstance()?.proxy;
const records = ref<Achievement[]>();
const failed = ref(false);
const keyword = ref("");
const draft = ref(keyword.value);
const major = ref("");
const minor = ref("");
const filters = ref<Record<string, string>>({});
const page = ref(1);
const category = (record: Achievement) => record.categoryKnown ? record.major : "其他";
const subcategory = (record: Achievement) => record.minor || "其他";
const tierMarked = (id: number, level: number) => isCollected("achievement-tiers", `${id}-${level}`);
const markTier = (record: Achievement, level: number) => toggleAchievementTier(record.id, record.tiers.map(tier => tier.tier), level);
const cards = computed(() => records.value?.map(record => ({ category: category(record) })) ?? []);
const star = asset("official/star-brown.png");
const majorOptions = computed(() => [...new Set(records.value?.map(category))]);
const minorOptions = computed(() => [...new Set(records.value?.filter(record =>
  !major.value || category(record) === major.value).map(subcategory))]);
const progress = computed(() => {
  const keys = records.value?.flatMap(record => record.tiers.map(({ tier }) => `${record.id}-${tier}`)) ?? [];
  return { marked: keys.filter(id => isCollected("achievement-tiers", id)).length, total: keys.length };
});
const results = computed(() => {
  const terms = searchTerms(keyword.value);
  return records.value?.filter(record => (!major.value || category(record) === major.value) &&
    (!minor.value || subcategory(record) === minor.value) &&
    facetMatches(filters.value.category, category(record)) &&
    (!filters.value.collect || record.tiers.some(tier => facetMatches(filters.value.collect, isCollected("achievement-tiers", `${record.id}-${tier.tier}`) ? "done" : "missing"))) &&
    matchesTerms(terms, record.id, record.name, record.desc, category(record), subcategory(record))) ?? [];
});
// #ifdef H5
const grouped = computed(() => Object.entries(Object.groupBy(results.value, category)).map(([name, rows]) =>
  ({ name, count: rows!.length, minors: Object.entries(Object.groupBy(rows!, subcategory)) })));
// #endif
const ordered = computed(() => {
  // #ifdef H5
  return grouped.value.flatMap(major => major.minors.flatMap(([, rows]) => rows!));
  // #endif
  // #ifndef H5
  return results.value;
  // #endif
});
const visible = computed(() => ordered.value.slice((page.value - 1) * catalogPageSize, page.value * catalogPageSize));
const visibleIds = computed(() => new Set(visible.value.map(record => record.id)));
const percent = computed(() => progress.value.total ? Math.round(progress.value.marked * 100 / progress.value.total) : 0);
const pages = computed(() => Math.ceil(results.value.length / catalogPageSize));
watch([keyword, major, minor, filters], () => { page.value = 1; }, { flush: "sync" });

function selectMajor(value: string) {
  major.value = value;
  minor.value = "";
}

function trackerNote(record: Achievement) {
  const goals = record.tracker?.goals;
  if (goals?.length && goals.join(",") !== record.tiers.map(tier => tier.target).join(",")) return goals.join("、");
}

onLoad(options => {
  const { q, anchor } = pageOptions(options);
  draft.value = keyword.value = q ?? "";
  loadVersionedData<Achievement[]>("achievements").then(data => {
    records.value = data;
    if (anchor) {
      const index = ordered.value.findIndex(record => "achievement-" + record.id === anchor);
      if (index >= 0) page.value = Math.floor(index / catalogPageSize) + 1;
      scrollToAnchor(anchor, owner);
    }
  }, () => { failed.value = true; });
});
</script>

<template>
  <WikiShell active="/achievements/">
    <!-- #ifdef H5 -->
    <h1 class="sr-only">成就</h1>
    <div v-if="records" class="progress-card">
      <div class="progress-card-info"><strong>成就档位标记进度：{{ progress.marked }} / {{ progress.total }}</strong><span class="progress-card-pct">{{ percent }}%</span></div>
      <div class="progress-bar"><div class="progress-fill" :style="{ width: percent + '%' }" /></div>
    </div>
    <CatalogFilters v-model:query="keyword" v-model:values="filters" kind="achievements" :cards="cards" :total="cards.length" :shown="results.length">
      <WikiPager :page="page" :pages="pages" :total="results.length" top @change="page = $event" />
    </CatalogFilters>
    <p v-if="!records" role="status">{{ failed ? '成就数据加载失败' : '正在读取成就图鉴…' }}</p>
    <template v-for="group in grouped" :key="group.name">
      <section v-if="group.minors.some(([, rows]) => rows?.some(record => visibleIds.has(record.id)))" class="wiki-section">
        <div class="section-head"><div class="section-title-group">
          <img class="official-star-bullet" :src="star" alt="" /><h2 class="section-title">{{ group.name }}</h2><span class="portal-count-pill">{{ group.count }} 项</span>
        </div></div>
        <template v-for="[name, rows] in group.minors" :key="name">
          <section v-if="rows?.some(record => visibleIds.has(record.id))" class="wiki-subsection ach-minor">
            <h3 class="subsection-title ach-minor-title"><span>{{ name }}</span><span class="portal-count-pill">{{ rows.length }} 项</span></h3>
            <div class="grid compact-grid">
              <CatalogCard v-for="record in rows.filter(record => visibleIds.has(record.id))" :id="'achievement-' + record.id"
                :key="record.id" :name="record.name" :sub="record.desc" hide-placeholder>
                <div class="tier-pill-row">
                  <div v-for="tier in record.tiers" :key="tier.tier" class="tier-action-wrap">
                    <button class="tier-btn tier-btn-sm" type="button" :aria-pressed="tierMarked(record.id, tier.tier)"
                      :class="{ done: tierMarked(record.id, tier.tier) }"
                      :aria-label="`${record.name}：目标 ${tier.target}`" @click="markTier(record, tier.tier)">{{ tierMarked(record.id, tier.tier) ? '✓ ' : '' }}{{ tier.target }}</button>
                  </div>
                </div>
                <div v-if="trackerNote(record)" class="ach-tracker-note">计数目标 {{ trackerNote(record) }}</div>
              </CatalogCard>
            </div>
          </section>
        </template>
      </section>
    </template>
    <WikiPager :page="page" :pages="pages" :total="results.length" @change="page = $event" />
    <!-- #endif -->
    <!-- #ifndef H5 -->
    <view class="wiki-stack">
      <view class="filter-bar wiki-stack">
        <text class="wiki-title" role="heading" aria-level="1">成就</text>
        <text v-if="records" class="wiki-muted">成就档位标记进度 {{ progress.marked }} / {{ progress.total }}</text>
        <SearchField v-model="draft" input-class="wiki-input" label="搜索成就" placeholder="搜索成就、分类或达成条件"
          @submit="keyword = $event" />
        <view class="wiki-row">
          <FilterPicker :model-value="major" label="大类" :options="majorOptions" @update:model-value="selectMajor" />
          <FilterPicker v-model="minor" label="小类" :options="minorOptions" />
        </view>
        <WikiPager :page="page" :pages="pages" :total="results.length" top @change="page = $event" />
      </view>
      <text class="wiki-muted" role="status">{{ failed ? "成就数据加载失败" : records ? `${results.length} / ${records.length} 项` : "正在读取成就图鉴…" }}</text>
      <view class="grid compact-grid">
        <view v-for="record in visible" :id="'achievement-' + record.id" :key="record.id" class="card achievement-card">
          <view>
            <text class="card-title wiki-heading" role="heading" aria-level="2">{{ record.name }}</text>
            <text class="tag tag-blue">{{ category(record) }} · {{ subcategory(record) }}</text>
          </view>
          <text v-if="record.desc" class="wiki-copy">{{ record.desc }}</text>
          <view class="wiki-row achievement-tiers">
            <button v-for="tier in record.tiers" :key="tier.tier" class="wiki-button" :aria-pressed="tierMarked(record.id, tier.tier)"
              :class="{ 'wiki-button-active': tierMarked(record.id, tier.tier) }" @click="markTier(record, tier.tier)">
              {{ tierMarked(record.id, tier.tier) ? '✓ ' : '' }}第 {{ tier.tier }} 档 · {{ tier.target }}
            </button>
          </view>
          <text v-if="trackerNote(record)" class="wiki-muted">计数目标 {{ trackerNote(record) }}</text>
        </view>
      </view>
      <WikiPager :page="page" :pages="pages" :total="results.length" @change="page = $event" />
    </view>
    <!-- #endif -->
  </WikiShell>
</template>

<style scoped>
.ach-minor { margin-top: 20px; }
.ach-minor:first-of-type { margin-top: 4px; }
.ach-minor-title { margin: 0 0 10px; font-size: 16px; font-weight: 900; color: var(--ink); gap: 7px; }
.ach-tracker-note { margin-top: 6px; font-size: 11px; line-height: 1.5; color: var(--ink-muted); }
</style>
