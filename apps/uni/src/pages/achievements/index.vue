<script setup lang="ts">
import { useCatalogFeed } from "../../shared/catalog-batch";
import { computed, getCurrentInstance, shallowRef, ref, watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { catalogPageSize } from "../../../../../src/lib/catalog-page";
import WikiButton from "../../components/WikiButton.vue";
import WikiImage from "../../components/WikiImage.vue";
import CatalogCard from "../../components/CatalogCard.vue";
import CatalogFilters from "../../components/CatalogFilters.vue";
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
const records = shallowRef<Achievement[]>();
const failed = ref(false);
const keyword = ref("");
const filters = ref<Record<string, string>>({});
const page = ref(1);
const category = (record: Achievement) => record.categoryKnown ? record.major : "其他";
const subcategory = (record: Achievement) => record.minor || "其他";
const tierMarked = (id: number, level: number) => isCollected("achievement-tiers", `${id}-${level}`);
const markTier = (record: Achievement, level: number) => toggleAchievementTier(record.id, record.tiers.map(tier => tier.tier), level);
const cards = computed(() => records.value?.map(record => ({ category: category(record) })) ?? []);
const star = asset("official/star-brown.png");
const tierKeys = computed(() => records.value?.flatMap(record => record.tiers.map(({ tier }) => `${record.id}-${tier}`)) ?? []);
const progress = computed(() => ({
  marked: tierKeys.value.filter(id => isCollected("achievement-tiers", id)).length, total: tierKeys.value.length,
}));
const results = computed(() => {
  const terms = searchTerms(keyword.value);
  return records.value?.filter(record =>
    facetMatches(filters.value.category, category(record)) &&
    (!filters.value.collect || record.tiers.some(tier => facetMatches(filters.value.collect, isCollected("achievement-tiers", `${record.id}-${tier.tier}`) ? "done" : "missing"))) &&
    matchesTerms(terms, record.id, record.name, record.desc, category(record), subcategory(record))) ?? [];
});
function groupBy(rows: Achievement[], key: (row: Achievement) => string) {
  const groups = new Map<string, Achievement[]>();
  for (const row of rows) {
    const name = key(row);
    const group = groups.get(name);
    if (group) group.push(row);
    else groups.set(name, [row]);
  }
  return [...groups];
}
const grouped = computed(() => new Map(groupBy(results.value, category).map(([name, rows]) => [name, {
  count: rows.length, minors: new Map(groupBy(rows, subcategory)),
}])));
const ordered = computed(() => [...grouped.value.values()].flatMap(group => [...group.minors.values()].flat()));
const { rendered, afterRender, mobile, locate } = useCatalogFeed("achievements", ordered, page, catalogPageSize, [keyword, filters]);
const pageGroups = computed(() => groupBy(rendered.value, category).map(([name, rows]) => {
  const group = grouped.value.get(name)!;
  return {
    name, count: group.count,
    minors: groupBy(rows, subcategory).map(([minor, entries]) => ({
      name: minor, count: group.minors.get(minor)!.length, rows: entries,
    })),
  };
}));
const percent = computed(() => progress.value.total ? Math.round(progress.value.marked * 100 / progress.value.total) : 0);
const pages = computed(() => Math.ceil(results.value.length / catalogPageSize));
watch([keyword, filters], () => { page.value = 1; }, { flush: "sync" });
watch(pages, count => { page.value = Math.min(page.value, Math.max(1, count)); });

function trackerNote(record: Achievement) {
  const goals = record.tracker?.goals;
  if (goals?.length && goals.join(",") !== record.tiers.map(tier => tier.target).join(",")) return goals.join("、");
}

onLoad(options => {
  const { q, anchor } = pageOptions(options);
  keyword.value = q ?? "";
  loadVersionedData<Achievement[]>("achievements").then(data => {
    records.value = data;
    if (anchor) {
      const index = ordered.value.findIndex(record => "achievement-" + record.id === anchor);
      locate(index);
      afterRender(() => scrollToAnchor(anchor, owner));
    }
  }, () => { failed.value = true; });
});

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

const shareOptions = { path: "/pages/achievements/index", title: "成就" };
onShareAppMessage(() => shareCard(shareOptions));
onShareTimeline(() => shareTimeline(shareOptions));
// #endif
</script>

<template>
  <WikiShell active="/achievements/">
    <h1 class="sr-only">成就</h1>
    <div v-if="records" class="progress-card achievement-progress">
      <div class="progress-card-info"><strong>成就档位标记进度：{{ progress.marked }} / {{ progress.total }}</strong><span class="progress-card-pct">{{ percent }}%</span></div>
      <div class="progress-bar"><div class="progress-fill" :style="{ width: percent + '%' }" /></div>
    </div>
    <CatalogFilters v-model:query="keyword" v-model:values="filters" kind="achievements" :cards="cards" :total="cards.length" :shown="results.length">
      <WikiPager v-if="!mobile" :page="page" :pages="pages" :total="results.length" top @change="page = $event" />
    </CatalogFilters>
    <p v-if="!records" role="status">{{ failed ? '成就数据加载失败' : '正在读取成就图鉴…' }}</p>
    <section v-for="group in pageGroups" :key="group.name" class="wiki-section achievement-group">
      <view class="section-head">
        <view class="section-title-group">
          <WikiImage class="official-star-bullet" :src="star" alt="" mode="aspectFit" />
          <h2 class="section-title">{{ group.name }}</h2><text class="portal-count-pill">{{ group.count }} 项</text>
        </view>
      </view>
      <section v-for="minor in group.minors" :key="minor.name" class="wiki-subsection ach-minor">
        <h3 class="subsection-title ach-minor-title"><text>{{ minor.name }}</text><text class="portal-count-pill">{{ minor.count }} 项</text></h3>
        <view class="grid compact-grid achievement-grid">
          <CatalogCard v-for="record in minor.rows" :id="'achievement-' + record.id" :key="record.id"
            :name="record.name" :sub="record.desc" hide-placeholder>
            <view class="tier-pill-row">
              <view v-for="tier in record.tiers" :key="tier.tier" class="tier-action-wrap">
                <WikiButton class="tier-btn tier-btn-sm" type="button" :aria-pressed="tierMarked(record.id, tier.tier)"
                  :class="{ done: tierMarked(record.id, tier.tier) }" :title="record.name + '：目标 ' + tier.target" :aria-label="record.name + '：目标 ' + tier.target"
                  @click="markTier(record, tier.tier)">{{ tierMarked(record.id, tier.tier) ? '✓ ' : '' }}{{ tier.target }}</WikiButton>
              </view>
            </view>
            <view v-if="trackerNote(record)" class="ach-tracker-note">计数目标 {{ trackerNote(record) }}</view>
          </CatalogCard>
        </view>
      </section>
    </section>
    <WikiPager v-if="!mobile" :page="page" :pages="pages" :total="results.length" @change="page = $event" />
  </WikiShell>
</template>
