<script setup lang="ts">
defineProps<{ label: string; options: readonly string[]; modelValue: string }>();
defineEmits<{ "update:modelValue": [value: string] }>();
</script>

<template>
  <!-- #ifdef H5 -->
  <select class="market-input" :value="modelValue" :aria-label="label"
    @change="$emit('update:modelValue', ($event.target as HTMLSelectElement).value)">
    <option value="">{{ label }} · 全部</option>
    <option v-for="option in options" :key="option" :value="option">{{ option }}</option>
  </select>
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <picker :range="['全部', ...options]" :value="options.indexOf(modelValue) + 1"
    @change="$emit('update:modelValue', options[Number($event.detail.value) - 1] ?? '')">
    <view class="wiki-button chip" :class="{ 'wiki-button-active': modelValue, active: modelValue }">{{ label }} · {{ modelValue || "全部" }}</view>
  </picker>
  <!-- #endif -->
</template>
