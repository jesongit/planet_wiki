<script setup lang="ts">
import { computed } from "vue";
import { COOKING_STAR_LEVELS, effectiveCookingStar } from "../../../../src/lib/journal-backup";
import { isCollected, setCookingStar, state, toggleCollected } from "../shared/journal";

const props = defineProps<{ id: number }>();
const star = computed(() => effectiveCookingStar(isCollected("cooking", props.id), state.cookingStars[props.id]));
</script>

<template>
  <view class="wiki-row" aria-label="料理熟练度">
    <button class="wiki-button" :class="{ 'wiki-button-active': star }" @click="toggleCollected('cooking', id)">{{ star ? '已收集' : '收集' }}</button>
    <picker :range="COOKING_STAR_LEVELS.map(level => level + ' 星')" :value="Math.max(0, star - 1)"
      @change="setCookingStar(id, COOKING_STAR_LEVELS[Number($event.detail.value)])">
      <view class="wiki-button">熟练度 {{ star ? star + ' 星' : '未记录' }}</view>
    </picker>
  </view>
</template>
