<script setup lang="ts">
import { computed, getCurrentInstance, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
// #ifdef H5
import CatalogCard from "../../components/CatalogCard.vue";
// #endif
import FilterPicker from "../../components/FilterPicker.vue";
import SearchField from "../../components/SearchField.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";
import { loadVersionedData } from "../../shared/data";
import type { GardeningData } from "../../shared/gardening";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";
import { matchesTerms, searchTerms } from "../../shared/search";

const owner = getCurrentInstance()?.proxy;
const chains = ref<(GardeningData["chains"][number] & { type: string })[]>();
const failed = ref(false);
const keyword = ref("");
const draft = ref("");
const type = ref("");
const types = ["花卉花株", "树木果树", "灌木草本"];
const tones = ["tag-purple", "tag-gold", "tag-green"];
const counts = computed(() => types.map(label => chains.value?.filter(chain => chain.type === label).length ?? 0));
const results = computed(() => {
  const terms = searchTerms(keyword.value);
  return chains.value?.filter(chain => (!type.value || chain.type === type.value) &&
    matchesTerms(terms, chain.seedName, chain.seedId, chain.chain, chain.flower, chain.type,
      chain.flowerMaterialId ?? undefined, ...chain.stages.map(stage => stage.id))) ?? [];
});

onLoad(options => {
  const { q, anchor } = pageOptions(options);
  draft.value = keyword.value = q ?? "";
  loadVersionedData<GardeningData>("gardening").then(data => {
    chains.value = data.chains.map(chain => ({
      ...chain, type: chain.initialEffect === "ITEM_USE_EFFECT_PLANT_TREE_SEEDLING" ? types[1] : chain.flower ? types[0] : types[2],
    }));
    if (anchor) scrollToAnchor(anchor, owner);
  }, () => { failed.value = true; });
});
</script>

<template>
  <WikiShell active="/gardening/chains/">
    <!-- #ifdef H5 -->
    <h1 class="sr-only">植物生长链</h1>
    <section id="chains" class="wiki-section farming-section">
      <div class="detail-sheet chains-toolbar-sheet"><div class="chains-toolbar">
        <SearchField v-model="draft" class="chains-search-form" input-class="chains-search-input" label="筛选植物生长链"
          placeholder="搜索生长阶段、ID 或拼音首字母…" @submit="keyword = $event" />
        <div class="flat-tabs" role="group" aria-label="按植物类型筛选生长链">
          <button type="button" class="flat-tab" :class="{ 'is-active': !type }" :aria-pressed="!type" @click="type = ''">全部 ({{ chains?.length ?? 0 }})</button>
          <button v-for="(label, index) in types" :key="label" type="button" class="flat-tab" :class="{ 'is-active': type === label }"
            :aria-pressed="type === label" @click="type = label">{{ label }} ({{ counts[index] }})</button>
        </div>
      </div></div>
      <div v-if="!results.length" class="detail-sheet chains-empty" role="status">
        <p class="detail-text">{{ failed ? '生长链加载失败' : chains ? '没有找到匹配的生长链记录，换个关键词试试吧。' : '正在读取生长链…' }}</p>
      </div>
      <div class="grid grid-3 chains-grid">
        <CatalogCard v-for="chain in results" :id="'chain-' + chain.seedId" :key="chain.seedId" class="chain-card" :name="chain.seedName" :icon="chain.icon" thumb-size="sm">
          <template #head-right><span class="tag tag-xs" :class="tones[types.indexOf(chain.type)]">{{ chain.type }}</span></template>
          <div v-if="chain.flower" class="card-meta chain-flower"><span class="tag tag-xs tag-purple">🌸 开花产物：{{ chain.flower }}</span></div>
          <ol class="chain-steps" :aria-label="chain.seedName + ' 生长阶段'">
            <li v-for="(step, index) in chain.chain.split(/\s*→\s*/).filter(Boolean)" :key="index" class="chain-step" :class="{ 'is-final': index === chain.stages.length - 1 }">
              <span class="chain-step-pill">{{ step }}</span><span v-if="index < chain.stages.length - 1" class="chain-step-arrow" aria-hidden="true">→</span>
            </li>
          </ol>
        </CatalogCard>
      </div>
    </section>
    <!-- #endif -->
    <!-- #ifndef H5 -->
    <view class="wiki-stack">
      <view class="detail-sheet chains-toolbar-sheet chains-toolbar wiki-stack">
        <WikiLink href="/gardening/" class="wiki-link">← 种植总览</WikiLink>
        <text class="wiki-title" role="heading" aria-level="1">植物生长链</text>
        <SearchField v-model="draft" input-class="wiki-input" label="搜索植物生长链"
          placeholder="搜索生长阶段、开花产物或 ID" @submit="keyword = $event" />
        <view class="wiki-row">
          <FilterPicker v-model="type" label="植物类型" :options="types" />
          <text v-if="chains" class="wiki-muted">{{ results.length }} / {{ chains.length }} 条</text>
        </view>
      </view>
      <text v-if="!chains || !results.length" role="status">{{ failed ? "生长链加载失败" : chains ? "没有符合条件的生长链" : "正在读取生长链…" }}</text>
      <view class="grid grid-3 chains-grid">
        <view v-for="chain in results" :id="'chain-' + chain.seedId" :key="chain.seedId" class="card chain-card wiki-stack">
          <view class="wiki-row">
            <image v-if="chain.icon" class="wiki-thumb" :src="asset(chain.icon)" mode="aspectFit" lazy-load />
            <view class="wiki-grow">
              <text class="wiki-heading" role="heading" aria-level="2">{{ chain.seedName }}</text>
              <text class="wiki-tag">{{ chain.type }}</text>
            </view>
          </view>
          <view class="chain-steps" aria-label="生长阶段">
            <view v-for="(stage, index) in chain.stages" :key="stage.id" class="wiki-row">
              <text v-if="index" class="chain-step-arrow" aria-hidden="true">→</text>
              <text class="chain-step-pill">{{ stage.name }}</text>
            </view>
          </view>
          <text v-if="chain.flower" class="tag tag-purple">开花产物 {{ chain.flower }}</text>
        </view>
      </view>
    </view>
    <!-- #endif -->
  </WikiShell>
</template>

<style scoped>
/* #ifdef H5 */
  .farming-section {
    margin-top: 0;
    scroll-margin-top: 84px;
  }
  .chains-toolbar-sheet {
    padding: 14px 18px;
    margin-bottom: 14px;
    border-radius: 20px;
  }
  .chains-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 14px;
  }
  .chains-search-form {
    flex: 1 1 220px;
    max-width: 340px;
    align-items: center;
  }
  .chains-search-form :deep(.chains-search-input) {
    height: 38px;
    padding: 0 16px;
    border: none;
    border-radius: var(--radius-pill);
    background: var(--paper-soft);
    color: var(--ink);
    font-family: inherit;
    font-size: 13.5px;
    outline: none;
    box-shadow: inset 0 0 0 1.5px var(--line-soft);
    transition: box-shadow 0.16s ease, background-color 0.16s ease;
  }
  .chains-search-form :deep(.chains-search-input:focus) {
    background: var(--paper-card);
    box-shadow: inset 0 0 0 2px var(--yellow-hover);
  }
  .chains-empty {
    text-align: center;
    padding: 24px;
  }
  .chains-grid {
    align-items: stretch;
  }
  .chain-card {
    scroll-margin-top: 88px;
  }
  .chain-card[hidden],
  .chains-empty[hidden] {
    display: none;
  }
  .chain-card.is-highlight {
    box-shadow: 0 0 0 2.5px var(--yellow-hover), var(--shadow-hover);
  }
  .chain-flower {
    margin-top: 6px;
  }
  .chain-steps {
    list-style: none;
    margin: 4px 0 0;
    padding: 10px 12px;
    border-radius: 14px;
    background: var(--paper-soft);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 4px;
  }
  .chain-step {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .chain-step-pill {
    display: inline-flex;
    align-items: center;
    padding: 2px 9px;
    border-radius: var(--radius-pill);
    background: var(--paper-card);
    color: var(--ink-2);
    font-size: 12px;
    font-weight: 700;
    line-height: 1.45;
    box-shadow: 0 1px 3px rgba(73, 60, 46, 0.06);
  }
  .chain-step.is-final .chain-step-pill {
    background: var(--yellow-soft);
    color: var(--ink);
    font-weight: 900;
  }
  .chain-step-arrow {
    color: var(--ink-muted);
    font-size: 11px;
    font-weight: 900;
  }
/* #endif */
</style>
