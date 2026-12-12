<script setup lang="ts">
defineOptions({ options: { virtualHost: true, styleIsolation: "apply-shared" } });
const props = defineProps<{
  options: readonly string[]; modelValue: number; label: string; placeholder?: string; disabled?: boolean;
  displayText?: string;
}>();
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
  <select :disabled="disabled || !options.length" class="market-input" :value="modelValue" :aria-label="label"
    @change="$emit('update:modelValue', Number(($event.target as HTMLSelectElement).value))">
    <option v-if="placeholder" :value="-1" disabled>{{ placeholder }}</option>
    <option v-for="(option, index) in options" :key="index" :value="index">{{ option }}</option>
  </select>
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <text v-if="disabled && displayText !== undefined" class="native-picker-value">{{ displayText }}</text>
  <picker v-else class="native-picker" mode="selector" :aria-label="label"
    :range="placeholder ? [placeholder, ...options] : options" :value="Math.max(0, modelValue + (placeholder ? 1 : 0))"
    :disabled="disabled || !options.length" @change="pick(Number($event.detail.value))">
    <view class="native-picker-face" :class="{ 'wiki-button chip': displayText === undefined }">
      <text class="native-picker-value">{{ displayText ?? options[modelValue] ?? placeholder ?? label }}</text>
      <text v-if="!disabled && options.length" class="native-picker-arrow">▾</text>
    </view>
  </picker>
  <!-- #endif -->
</template>
