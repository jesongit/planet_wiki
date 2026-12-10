<script setup lang="ts">
import { computed } from "vue";
import WikiIcon from "../../components/WikiIcon.vue";
import { CREATURE_STAR_LEVELS, nextCreatureStar, type CreatureStar } from "../../shared/creatures";
import { getCreatureStar, isCollected, setCreatureStar, toggleCollected } from "../../shared/journal";

const props = defineProps<{ id: number; scores?: number[]; compact?: boolean }>();
const collected = computed(() => isCollected("creatures", props.id));
const current = computed(() => getCreatureStar(props.id));

function changeStar(star: CreatureStar) {
  const next = nextCreatureStar(current.value, star);
  if (next !== current.value) setCreatureStar(props.id, next);
}
</script>

<template>
  <view class="entry-actions" :class="compact ? 'is-inline' : 'is-compact'">
    <button type="button" class="entry-icon-btn check-btn is-collect" :class="{ 'is-active': collected }"
      :aria-label="collected ? '已收集' : '收集'" :title="collected ? '已收集' : '收集'" :aria-pressed="collected"
      @click="toggleCollected('creatures', id, Boolean(scores))"><WikiIcon name="check" /></button>
    <view v-if="collected && scores" class="creature-stars" role="group" :aria-label="'当前 ' + current + ' 星'">
      <button v-for="star in CREATURE_STAR_LEVELS" :key="star" type="button" class="star-pill"
        :class="{ 'is-active': current >= star }" :aria-pressed="current >= star"
        :aria-label="star + ' 星 · 累计 ' + scores[star - 1] + ' 分'" @click="changeStar(star)">★</button>
    </view>
  </view>
</template>

<style scoped>
.creature-stars { display: inline-flex; gap: 2px; align-items: center; }
.star-pill { width: 24px; height: 24px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--ink-muted); line-height: 24px; }
.star-pill.is-active { color: var(--gold); }
.star-pill:hover, .star-pill:focus-visible { background: var(--yellow-soft); }
</style>
