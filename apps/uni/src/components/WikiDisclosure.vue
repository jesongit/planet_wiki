<script setup lang="ts">
import { ref } from "vue";
import WikiButton from "./WikiButton.vue";

defineProps<{ label: string }>();
const open = ref(false);
</script>

<template>
  <!-- #ifdef H5 -->
  <details class="event-rules-details world-details">
    <summary>{{ label }}</summary>
    <slot />
  </details>
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <view class="event-rules-details world-details">
    <WikiButton class="filter-quick-link" :aria-expanded="open" @click="open = !open">{{ label }} {{ open ? '▴' : '▾' }}</WikiButton>
    <slot v-if="open" />
  </view>
  <!-- #endif -->
</template>

<style scoped>
.world-details { margin-top: 10px; }
</style>
