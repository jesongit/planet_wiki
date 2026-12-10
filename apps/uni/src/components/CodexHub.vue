<script setup lang="ts">
import { collectionProgress, collectionScore, type CollectionMetric } from "../shared/home";
import WikiIcon from "./WikiIcon.vue";
import WikiLink from "./WikiLink.vue";

defineProps<{ entries: CollectionMetric[]; active?: string }>();
</script>

<template>
  <nav class="codex-hub" aria-label="万象收藏入口">
    <WikiLink v-for="entry in entries" :key="entry.category" :href="entry.href" class="codex-hub-btn"
      :class="{ 'is-active': entry.href === active, 'is-complete': !!entry.total && collectionProgress(entry) === entry.total }"
      :data-hub-progress="entry.ids ? entry.key : undefined" :aria-label="entry.label"
      :aria-current="entry.href === active ? 'page' : undefined">
      <view class="codex-hub-text">
        <view class="codex-hub-label">
          <WikiIcon class="codex-hub-icon" :name="entry.category === 'materials' ? 'gem' : entry.category" />
          <strong>{{ entry.shortLabel }}</strong>
        </view>
        <text class="codex-hub-count">{{ entry.ids ? collectionProgress(entry) + "/" + entry.total : entry.total }}
          <text v-if="entry.scores" class="collection-score">({{ collectionScore(entry) }})</text>
        </text>
      </view>
      <view v-if="entry.ids" class="codex-hub-bar" role="progressbar" :aria-label="entry.label"
        :aria-valuenow="entry.total ? Math.round(collectionProgress(entry) * 100 / entry.total) : 0">
        <view class="codex-hub-fill" :style="{ width: (entry.total ? collectionProgress(entry) * 100 / entry.total : 0) + '%' }" />
      </view>
    </WikiLink>
  </nav>
</template>
