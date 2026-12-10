<script setup lang="ts">
import { computed, getCurrentInstance, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import FilterPicker from "../../components/FilterPicker.vue";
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
const type = ref("");
const types = ["花卉花株", "树木果树", "灌木草本"];
const results = computed(() => {
  const terms = searchTerms(keyword.value);
  return chains.value?.filter(chain => (!type.value || chain.type === type.value) &&
    matchesTerms(terms, chain.seedName, chain.seedId, chain.chain, chain.flower, chain.type,
      chain.flowerMaterialId ?? undefined, ...chain.stages.map(stage => stage.id))) ?? [];
});

onLoad(options => {
  const { q, anchor } = pageOptions(options);
  keyword.value = q ?? "";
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
    <view class="wiki-stack">
      <view class="detail-sheet chains-toolbar-sheet chains-toolbar wiki-stack">
        <WikiLink href="/gardening/" class="wiki-link">← 种植总览</WikiLink>
        <text class="wiki-title" role="heading" aria-level="1">植物生长链</text>
        <input v-model="keyword" class="wiki-input chains-search-input" placeholder="搜索生长阶段、开花产物或 ID" aria-label="搜索植物生长链" />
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
  </WikiShell>
</template>
