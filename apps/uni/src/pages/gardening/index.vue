<script setup lang="ts">
import { computed, ref } from "vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
import { loadVersionedData } from "../../shared/data";
import { gardeningLinks, plainPlantText, wateringRows, type GardeningData } from "../../shared/gardening";

const garden = ref<GardeningData>();
const failed = ref(false);
const watering = computed(() => garden.value ? wateringRows(garden.value.watering) : []);

loadVersionedData<GardeningData>("gardening").then(data => { garden.value = data; }, () => { failed.value = true; });
</script>

<template>
  <WikiShell active="/gardening/">
    <view class="wiki-stack">
      <text class="page-title wiki-title" role="heading" aria-level="1">种植专题</text>
      <view class="portal-grid portal-grid-compact">
        <WikiLink v-for="entry in gardeningLinks" :key="entry.href" :href="entry.href" class="portal-card portal-card-compact wiki-stack">
          <text class="wiki-heading">{{ entry.title }} →</text>
          <text class="wiki-muted">{{ entry.description }}</text>
        </WikiLink>
      </view>
      <WikiLink href="/gathering/all/" class="wiki-link">野外采集大全 →</WikiLink>
      <view v-if="garden" class="wiki-stack">
        <view class="detail-sheet wiki-stack">
          <text class="wiki-heading" role="heading" aria-level="2">肥料</text>
          <view v-for="fertilizer in garden.fertilizers" :key="fertilizer.itemId">
            <text class="wiki-bold">{{ fertilizer.name }}</text>
            <view>{{ plainPlantText(fertilizer.desc) }}</view>
          </view>
        </view>
        <view class="detail-sheet wiki-stack">
          <text class="wiki-heading" role="heading" aria-level="2">浇水档位</text>
          <text class="wiki-muted">数值来自游戏配置，{{ garden.watering.note }}。</text>
          <view v-for="row in watering" :key="row.value" class="wiki-row">
            <text class="wiki-bold">{{ row.value }}</text>
            <text v-if="row.visitorTier" class="wiki-tag">访客第 {{ row.visitorTier }} 档</text>
            <text v-if="row.neighborTier" class="wiki-tag">友邻第 {{ row.neighborTier }} 档</text>
          </view>
        </view>
        <view class="detail-sheet wiki-stack">
          <text class="wiki-heading" role="heading" aria-level="2">种植提示</text>
          <view v-for="(tip, index) in garden.tips" :key="index">
            <text class="wiki-bold">{{ tip.topic }}</text>
            <view class="wiki-copy">{{ plainPlantText(tip.text) }}</view>
          </view>
        </view>
      </view>
      <text v-else role="status">{{ failed ? "种植数据加载失败" : "正在读取种植数据…" }}</text>
    </view>
  </WikiShell>
</template>
