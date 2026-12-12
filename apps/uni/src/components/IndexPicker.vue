<script setup lang="ts">
const props = defineProps<{ options: readonly string[]; modelValue: number; label: string; placeholder?: string }>();
const emit = defineEmits<{ "update:modelValue": [value: number] }>();

// #ifndef H5
function pick(index: number) {
  if (props.placeholder) index--;
  if (index >= 0) emit("update:modelValue", index);
}
// #endif
</script>

<template>
  <!-- #ifdef H5 -->
  <select class="market-input" :value="modelValue" :aria-label="label"
    @change="$emit('update:modelValue', Number(($event.target as HTMLSelectElement).value))">
    <option v-if="placeholder" :value="-1" disabled>{{ placeholder }}</option>
    <option v-for="(option, index) in options" :key="index" :value="index">{{ option }}</option>
  </select>
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <picker :range="placeholder ? [placeholder, ...options] : options" :value="Math.max(0, modelValue + (placeholder ? 1 : 0))"
    :disabled="!options.length" @change="pick(Number($event.detail.value))">
    <view class="wiki-button chip">{{ options[modelValue] ?? placeholder ?? label }} ▾</view>
  </picker>
  <!-- #endif -->
</template>
