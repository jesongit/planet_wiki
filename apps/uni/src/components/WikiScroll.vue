<script setup lang="ts">
defineOptions({ options: { virtualHost: true } });
defineProps<{ horizontal?: boolean; label?: string }>();
const emit = defineEmits<{ lower: [] }>();
// #ifdef H5
function checkLower(event: Event) {
  const el = event.currentTarget as HTMLElement;
  if (el.scrollTop > 0 && el.scrollHeight - el.scrollTop - el.clientHeight < 60) emit('lower');
}
// #endif
</script>

<template>
  <!-- #ifdef H5 -->
  <view @scroll="checkLower" :tabindex="horizontal ? undefined : 0" :role="label ? 'region' : undefined" :aria-label="label"><slot /></view>
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <scroll-view @scrolltolower="emit('lower')" :scroll-x="!!horizontal" :scroll-y="!horizontal" :aria-label="label"><slot /></scroll-view>
  <!-- #endif -->
</template>
