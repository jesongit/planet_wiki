<script setup lang="ts">
defineProps<{ label: string; options: readonly string[]; modelValue: string }>();
defineEmits<{ "update:modelValue": [value: string] }>();
</script>

<template>
  <picker :range="['全部', ...options]" :value="options.indexOf(modelValue) + 1"
    @change="$emit('update:modelValue', options[Number($event.detail.value) - 1] ?? '')">
    <view class="wiki-button chip" :class="{ 'wiki-button-active': modelValue, active: modelValue }">{{ label }} · {{ modelValue || "全部" }}</view>
  </picker>
</template>
