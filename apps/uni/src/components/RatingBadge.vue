<script setup lang="ts">
import { computed } from 'vue';
import WikiButton from './WikiButton.vue';
import WikiImage from './WikiImage.vue';
import { asset } from '../shared/assets';
import { effectiveCookingStar } from '../../../../src/lib/journal-backup';
import { creatureLevel, isCollected, state, toggleCookingStar, toggleCreatureStar } from '../shared/journal';

const props = defineProps<{ kind: 'creatures' | 'cooking'; id: number }>();
const creature = computed(() => props.kind === 'creatures');
const level = computed(() => creature.value
  ? creatureLevel(props.id)
  : effectiveCookingStar(isCollected('cooking', props.id), state.cookingStars[props.id]));
const badge = computed(() => creature.value
  ? { label: 'MAX', icon: 'rating/max.svg' }
  : { label: '完美', icon: 'rating/perfect.svg' });
function unlock() {
  if (creature.value) toggleCreatureStar(props.id, level.value === 4 ? 3 : 4);
  else toggleCookingStar(props.id, 4);
}
</script>

<template>
  <WikiButton v-if="level >= 3" class="rating-badge" :class="{ unlocked: level === 4 }"
    :aria-pressed="level === 4" :aria-label="`${level === 4 ? '已解锁' : '解锁'}${badge.label}`"
    :title="level === 4 ? `取消 ${badge.label}` : `点击解锁 ${badge.label}`" @click.stop.prevent="unlock">
    <WikiImage class="rating-badge-image" :src="asset(badge.icon)" alt="" mode="aspectFit" />
  </WikiButton>
</template>

<style scoped>
.rating-badge { position: absolute; z-index: 2; left: 50%; bottom: -5px; transform: translateX(-50%); width: 52px; height: 21px; min-height: 21px; padding: 0; border: 0; border-radius: 0; background: transparent; box-shadow: none; }
.rating-badge :deep(.rating-badge-image) { width: 100%; height: 100%; object-fit: contain; filter: grayscale(1); opacity: .34; }
.rating-badge.unlocked :deep(.rating-badge-image) { filter: none; opacity: 1; }
.rating-badge:active:enabled { transform: translateX(-50%); }
</style>
