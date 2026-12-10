<script setup lang="ts">
import CodexFacts from "./CodexFacts.vue";
import WikiLink from "./WikiLink.vue";
import { asset } from "../shared/assets";
import type { CatalogDetail } from "../shared/catalog";

defineProps<{ item: CatalogDetail; setHref?: string; setName?: string }>();
</script>

<template>
  <view class="wiki-stack catalog-detail">
    <view class="wiki-row">
      <image v-if="item.iconBig" class="wiki-hero-image detail-image" :src="asset(item.iconBig)" mode="aspectFit" lazy-load />
      <view class="wiki-grow">
        <text v-if="item.desc" class="wiki-copy">{{ item.desc }}</text>
        <view v-if="item.source" class="wiki-muted">来源 · {{ item.source }}</view>
        <view v-if="item.tvPage" class="wiki-muted">{{ item.tvPage }}</view>
        <WikiLink v-if="setHref" class="wiki-link" :href="setHref">{{ setName }}套装</WikiLink>
        <view v-if="item.furnitureDetails?.size" class="wiki-muted">
          尺寸 {{ item.furnitureDetails.size.width }} × {{ item.furnitureDetails.size.depth }}
        </view>
        <view v-if="item.cardSource" class="wiki-muted">{{ item.cardName }} · {{ item.cardSource }}</view>
        <view v-if="item.prodSource && item.prodSource !== item.source" class="wiki-muted">成品来源 · {{ item.prodSource }}</view>
      </view>
    </view>
    <view v-if="item.mats?.length" class="wiki-stack">
      <text class="wiki-bold">制作材料</text>
      <view class="wiki-row">
        <view v-for="material in item.mats" :key="material.id" class="wiki-row wiki-tag">
          <image v-if="material.icon" class="material-icon" :src="asset(material.icon)" mode="aspectFit" />
          <text>{{ material.name }} ×{{ material.qty }}</text>
        </view>
      </view>
    </view>
    <view v-if="item.questSources?.length">
      <text class="wiki-bold">任务来源</text>
      <view v-for="(quest, index) in item.questSources" :key="index" class="wiki-list-row">
        <text>{{ item.questTitles?.find(entry => entry.id === quest.taskId)?.title || '任务 ' + quest.taskId }} ×{{ quest.qty }}</text>
      </view>
    </view>
    <view v-if="item.neighborSources?.length">
      <text class="wiki-bold">友邻来源</text>
      <WikiLink v-for="(neighbor, index) in item.neighborSources" :key="index" class="wiki-link wiki-list-row" :href="neighbor.href">
        {{ neighbor.label }}<text v-if="neighbor.sourceText !== neighbor.label" class="wiki-muted">{{ neighbor.sourceText }}</text>
      </WikiLink>
    </view>
    <CodexFacts v-if="item.codexFacts" :facts="item.codexFacts" />
  </view>
</template>

<style scoped>
.catalog-detail { border-top: 1px solid var(--line); padding-top: 9px; }
.detail-image { width: 90px; height: 90px; }
.material-icon { width: 26px; height: 26px; }
</style>
