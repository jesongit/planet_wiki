<script setup lang="ts">
import { computed } from "vue";
import { asset } from "../shared/assets";

const props = defineProps<{ value: number; currency?: "街乐果冻" | "足迹" }>();
const icons = { 街乐果冻: 76664, 足迹: 61138 };
const icon = computed(() => asset(`standalone/${props.currency ? icons[props.currency] : 58952}.png`));
</script>

<template>
  <span class="catalog-price" :class="{ 'other-currency': currency }">
    <img :src="icon" :alt="currency || ''" width="14" height="14" loading="lazy" decoding="async" />
    <span>{{ currency ? value.toLocaleString('zh-CN') : value + ' 碎钱' }}</span>
  </span>
</template>

<style scoped>
.catalog-price { display: inline-flex; align-items: center; gap: 4px; color: var(--ink-2); font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.catalog-price.other-currency { font-weight: 700; }
.catalog-price img { flex: none; object-fit: contain; }
</style>
