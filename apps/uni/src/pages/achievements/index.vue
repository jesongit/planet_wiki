<script setup lang="ts">
import { computed, getCurrentInstance, ref, watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { catalogPageSize } from "../../../../../src/lib/catalog-page";
import CollectButton from "../../components/CollectButton.vue";
import FilterPicker from "../../components/FilterPicker.vue";
import WikiPager from "../../components/WikiPager.vue";
import WikiShell from "../../components/WikiShell.vue";
import { loadVersionedData } from "../../shared/data";
import { isCollected } from "../../shared/journal";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";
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
const major = ref("");
const minor = ref("");
const page = ref(1);
const category = (record: Achievement) => record.categoryKnown ? record.major : "其他";
const subcategory = (record: Achievement) => record.minor || "其他";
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
    matchesTerms(terms, record.id, record.name, record.desc, category(record), subcategory(record))) ?? [];
});
const visible = computed(() => results.value.slice((page.value - 1) * catalogPageSize, page.value * catalogPageSize));
const pages = computed(() => Math.ceil(results.value.length / catalogPageSize));
watch([keyword, major, minor], () => { page.value = 1; }, { flush: "sync" });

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
  keyword.value = q ?? "";
  loadVersionedData<Achievement[]>("achievements").then(data => {
    records.value = data;
    if (anchor) {
      const index = results.value.findIndex(record => "achievement-" + record.id === anchor);
      if (index >= 0) page.value = Math.floor(index / catalogPageSize) + 1;
      scrollToAnchor(anchor, owner);
    }
  }, () => { failed.value = true; });
});
</script>

<template>
  <WikiShell active="/achievements/">
    <view class="wiki-stack">
      <view class="filter-bar wiki-stack">
        <text class="wiki-title" role="heading" aria-level="1">成就</text>
        <text v-if="records" class="wiki-muted">成就档位标记进度 {{ progress.marked }} / {{ progress.total }}</text>
        <input v-model="keyword" class="wiki-input" placeholder="搜索成就、分类或达成条件" aria-label="搜索成就" />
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
            <CollectButton v-for="tier in record.tiers" :key="tier.tier" kind="achievement-tiers"
              :id="record.id + '-' + tier.tier" :label="`第 ${tier.tier} 档 · ${tier.target}`"
              :checked-label="`✓ 第 ${tier.tier} 档 · ${tier.target}`" />
          </view>
          <text v-if="trackerNote(record)" class="wiki-muted">计数目标 {{ trackerNote(record) }}</text>
        </view>
      </view>
      <WikiPager :page="page" :pages="pages" :total="results.length" @change="page = $event" />
    </view>
  </WikiShell>
</template>
