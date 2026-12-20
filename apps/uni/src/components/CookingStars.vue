<script setup lang="ts">
import WikiButton from "./WikiButton.vue";
import { computed } from "vue";
import { COOKING_STAR_LEVELS, effectiveCookingStar } from "../../../../src/lib/journal-backup";
import { isCollected, state, toggleCookingStar } from "../shared/journal";

const props = defineProps<{ id: number; outsideCodex?: boolean }>();
const star = computed(() => effectiveCookingStar(isCollected("cooking", props.id), state.cookingStars[props.id]));
const label = (level: number) => `将熟练度标记为 ${level} 星`
  + (props.outsideCodex ? " · 不计入图鉴收藏值" : "")
  + (star.value === level ? " · 当前星级，再点取消标记" : "");
</script>

<template>
  <view class="entry-actions is-inline">
    <view class="creature-stars rating-stars cooking-stars" role="group" :aria-label="`菜肴熟练度 · ${star ? `当前 ${star} 星` : '未标记'}`">
      <WikiButton v-for="level in COOKING_STAR_LEVELS.slice(0, 3)" :key="level" type="button" class="entry-icon-btn creature-star cooking-star"
        :class="{ 'is-active': star >= level }" :aria-pressed="star >= level" :title="label(level)" :aria-label="label(level)"
        @click.stop="toggleCookingStar(id, level)" />
    </view>
  </view>
</template>
