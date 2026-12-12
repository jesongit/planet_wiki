<script setup lang="ts">
import type { CodexFacts } from "../shared/catalog";

defineProps<{ facts: CodexFacts }>();
</script>

<template>
  <view class="wiki-stack">
    <text class="wiki-heading">拾光收藏</text>
    <view v-if="facts.extra.length" class="wiki-specs">
      <view v-for="([label, value], index) in facts.extra" :key="index" class="wiki-spec">
        <view class="wiki-muted">{{ label }}</view><text>{{ value }}</text>
      </view>
    </view>
    <view v-if="facts.objectives.length || facts.milestones.length">
      <text class="wiki-bold">研究课题</text>
      <view v-for="(line, index) in [...facts.objectives, ...facts.milestones]" :key="index">{{ line }}</view>
    </view>
    <view v-if="facts.researchPools.length">
      <text class="wiki-bold">研究奖励池</text>
      <view v-for="line in facts.researchPools" :key="line">{{ line }}</view>
    </view>
  </view>
</template>
