<script setup lang="ts">
import { computed } from "vue";
import { collectionProgress, collectionScore, type CollectionMetric } from "../shared/home";
import WikiIcon from "./WikiIcon.vue";
import WikiLink from "./WikiLink.vue";

const props = defineProps<{ entries: CollectionMetric[]; active?: string }>();
const rows = computed(() => props.entries.map(entry => ({
  entry,
  progress: computed(() => collectionProgress(entry)),
  score: computed(() => entry.scores ? collectionScore(entry) : undefined),
})));
</script>

<template>
  <nav class="codex-hub" aria-label="万象收藏入口">
    <WikiLink v-for="{ entry, progress, score } in rows" :key="entry.category" :href="entry.href" class="codex-hub-btn"
      :class="{ 'is-active': entry.href === active, 'is-complete': !!entry.total && progress.value === entry.total }"
      :data-hub-progress="entry.ids ? entry.key : undefined" :aria-label="entry.label"
      :aria-current="entry.href === active ? 'page' : undefined">
      <view class="codex-hub-text">
        <view class="codex-hub-label">
          <WikiIcon class="codex-hub-icon" :name="entry.category === 'materials' ? 'gem' : entry.category" />
          <strong>{{ entry.shortLabel }}</strong>
        </view>
        <text class="codex-hub-count">{{ entry.ids ? progress.value + "/" + entry.total : entry.total }}
          <text v-if="score.value !== undefined" class="collection-score">({{ score.value }})</text>
        </text>
      </view>
      <view v-if="entry.ids" class="codex-hub-bar" role="progressbar" :aria-label="entry.label"
        :aria-valuenow="entry.total ? Math.round(progress.value * 100 / entry.total) : 0">
        <view class="codex-hub-fill" :style="{ width: (entry.total ? progress.value * 100 / entry.total : 0) + '%' }" />
      </view>
    </WikiLink>
  </nav>
</template>
