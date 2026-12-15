<script setup lang="ts">
defineOptions({ options: { virtualHost: true } });
// #ifdef H5
import { NativeInput } from "../../components/NativeControls";
// #endif
defineProps<{ min: number; max: number; modelValue: number; name: string; label: string; unit: string }>();
const emit = defineEmits<{ 'update:modelValue': [value: number] }>();
</script>

<template>
  <label v-if="min < max" class="market-consignment-range">
    <text>{{ label }}：</text>
    <!-- #ifdef H5 -->
    <NativeInput type="range" class="market-consignment-slider" :min="min" :max="max" :value="modelValue" step="1"
      :aria-label="name + ' ' + label" :aria-valuetext="modelValue + ' ' + unit" @input="emit('update:modelValue', ($event.target as HTMLInputElement).valueAsNumber)" />
    <!-- #endif -->
    <!-- #ifndef H5 -->
    <slider class="market-consignment-slider" :min="min" :max="max" :step="1" :value="modelValue" :block-size="18" activeColor="#eab546"
      :aria-label="name + ' ' + label" @changing="emit('update:modelValue', $event.detail.value)" @change="emit('update:modelValue', $event.detail.value)" />
    <!-- #endif -->
  </label>
</template>
