<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import CreatureActions from "./CreatureActions.vue";
import WikiShell from "../../components/WikiShell.vue";
import {
  creatureDimensions, creatureDisplayNumber, creatureListTags, creatureQuality, creatureSeasons, filterCreatures,
  sortCreatures, type Creature, type CreatureSort,
} from "../../shared/creatures";
import CatalogCard from "../../components/CatalogCard.vue";
import { loadVersionedData } from "../../shared/data";
import { gameClock } from "../../shared/home";
import { isCollected } from "../../shared/journal";
import { creatureDetailUrl, pageOptions } from "../../shared/routes";

const creatures = ref<Creature[]>([]);
const loading = ref(true);
const error = ref(false);
const keyword = ref("");
const nowOnly = ref(false);
const picks = reactive<Record<string, number>>({});
const collectModes = [
  { value: "all", label: "全部" },
  { value: "done", label: "已收集" },
  { value: "missing", label: "未收集" },
] as const;
const collect = ref<(typeof collectModes)[number]["value"]>("all");
const orders: { value: CreatureSort; label: string }[] = [
  { value: "id", label: "默认" },
  { value: "name", label: "名称" },
  { value: "quality", label: "品质" },
  { value: "missing", label: "收集状态" },
];
const order = ref(0);
const collected = (id: number) => isCollected("creatures", id);
const options = computed(() => Object.entries(creatureDimensions).map(([key, dim]) => {
  const values = new Set(key === "season" ? creatureSeasons : []);
  for (const animal of creatures.value) {
    for (const value of dim.value(animal).split("、")) {
      if (value) values.add(value);
    }
  }
  const choices = [...values].map(value => ({ value, label: "format" in dim ? dim.format(value) : value }));
  return { key, label: dim.label, choices: [{ value: "", label: "全部" }, ...choices] };
}));
const scoped = computed(() => creatures.value.filter(animal => animal.inHomepageCodex));
const marked = computed(() => scoped.value.filter(({ id }) => collected(id)).length);
const visible = computed(() => {
  const selected = Object.fromEntries(options.value.map(({ key, choices }) => [key, choices[picks[key] ?? 0].value]));
  const clock = gameClock(new Date());
  const candidates = nowOnly.value ? creatures.value.filter(animal => !collected(animal.id)
    && (!animal.time || /全天|任意/.test(animal.time) || animal.time.includes(clock.period))
    && (!animal.season || /全年|任意/.test(animal.season) || animal.season.includes(clock.season))) : creatures.value;
  const matching = filterCreatures(candidates, { ...selected, keyword: keyword.value, collect: collect.value }, collected);
  return sortCreatures(matching, orders[order.value].value, undefined, collected);
});

function toggleNow() {
  nowOnly.value = !nowOnly.value;
  if (nowOnly.value && collect.value === "done") collect.value = "all";
}

function selectCollect(mode: typeof collect.value) {
  collect.value = mode;
  if (mode === "done") nowOnly.value = false;
}

async function load() {
  loading.value = true;
  error.value = false;
  await loadVersionedData<Creature[]>("creatures").then(result => { creatures.value = result; }, () => { error.value = true; });
  loading.value = false;
}

onLoad(options => {
  const query = pageOptions(options);
  keyword.value = query.q ?? "";
  nowOnly.value = query.now === "1";
  load();
});
</script>

<template>
  <WikiShell active="/creatures/" codex>
  <view class="creature-page">
    <view class="filter-bar wiki-stack">
      <text class="creature-title" role="heading" aria-level="1">动物图鉴</text>
      <text v-if="!loading && !error" class="creature-muted">已收集 {{ marked }} / {{ scoped.length }}</text>
      <view class="filter-search-row">
        <input v-model="keyword" class="wiki-input input-box" placeholder="搜索名称、英文名、ID 或图鉴编号" aria-label="搜索动物" />
        <button type="button" class="filter-now-btn wiki-button" :class="{ 'wiki-button-active': nowOnly }"
          :aria-pressed="nowOnly" @click="toggleNow">⚡ 此刻可抓</button>
      </view>
      <view class="wiki-row">
        <picker v-for="option in options" :key="option.key" :range="option.choices" range-key="label"
          :value="picks[option.key] ?? 0" @change="picks[option.key] = Number($event.detail.value)">
          <view class="wiki-button chip">{{ option.label }} · {{ option.choices[picks[option.key] ?? 0].label }}</view>
        </picker>
        <picker :range="orders" range-key="label" :value="order" @change="order = Number($event.detail.value)">
          <view class="wiki-button chip">排序 · {{ orders[order].label }}</view>
        </picker>
      </view>
      <view class="wiki-row">
        <button v-for="mode in collectModes" :key="mode.value" class="wiki-button tab-btn"
          :class="{ 'wiki-button-active': collect === mode.value }" :aria-pressed="collect === mode.value"
          @click="selectCollect(mode.value)">{{ mode.label }}</button>
      </view>
    </view>

    <view v-if="loading" class="status">正在读取动物图鉴…</view>
    <view v-else-if="error" class="status">
      <text>动物数据加载失败</text>
      <button size="mini" @click="load">重试</button>
    </view>
    <view v-else class="status">{{ visible.length ? `共 ${visible.length} 条` : "没有符合条件的动物" }}</view>

    <view class="grid compact-grid">
      <CatalogCard v-for="animal in visible" :key="animal.id" :name="animal.name" :icon="animal.icon"
        :sub="creatureDisplayNumber(animal) ? '#' + creatureDisplayNumber(animal) : animal.en"
        :tier="creatureQuality(animal.codexStarScores)?.tier" :tier-label="creatureQuality(animal.codexStarScores)?.label"
        :tags="[animal.cat, ...creatureListTags(animal)]" :href="creatureDetailUrl(animal.id)">
        <CreatureActions :id="animal.id" :scores="animal.codexStarScores?.totals" />
      </CatalogCard>
    </view>
  </view>
  </WikiShell>
</template>

<style scoped>
.status { margin: 12px 0; color: var(--ink-muted); }
.status button { margin-left: 8px; }
</style>
