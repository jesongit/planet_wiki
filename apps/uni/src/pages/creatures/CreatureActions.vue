<script setup lang="ts">
import { computed } from "vue";
import { CREATURE_STAR_LEVELS, effectiveCreatureStar } from "../../../../../src/lib/journal-backup";
import { isCollected, state, toggleCreatureStar } from "../../shared/journal";

const props = defineProps<{ id: number; scores?: readonly number[]; inline?: boolean; outsideCodex?: boolean }>();
const current = computed(() => effectiveCreatureStar(isCollected("creatures", props.id), state.creatureStars[props.id]));

function label(level: number) {
  const points = props.scores?.[level - 1];
  return `标记为 ${level} 星`
    + (points === undefined ? "" : ` · 累计 ${points} 分`)
    + (props.outsideCodex ? " · 不计入图鉴收藏值" : "")
    + (current.value === level ? " · 当前星级，再点取消标记" : "");
}
</script>

<template>
  <view class="entry-actions" :class="{ 'is-inline': inline }">
    <view class="creature-stars" role="group" :aria-label="`生物标记星级 · ${current ? `当前 ${current} 星` : '未标记'}`">
      <button v-for="level in CREATURE_STAR_LEVELS" :key="level" type="button" class="entry-icon-btn creature-star"
        :class="{ 'is-active': current >= level }" :aria-pressed="current >= level" :title="label(level)" :aria-label="label(level)"
        @click.stop="toggleCreatureStar(id, level)">
        <!-- #ifndef H5 -->
        {{ current >= level ? '★' : '☆' }}
        <!-- #endif -->
      </button>
    </view>
  </view>
</template>
