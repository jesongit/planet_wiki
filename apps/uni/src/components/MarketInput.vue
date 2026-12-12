<script setup lang="ts">
defineOptions({ options: { virtualHost: true } });
import { ref, nextTick } from "vue";
// #ifdef H5
import { NativeInput } from "./NativeControls";
const input = ref<InstanceType<typeof NativeInput>>();
// #endif
const props = defineProps<{ modelValue: string; placeholder?: string; ariaLabel?: string; cropId?: number; numeric?: boolean; decimal?: boolean; maxlength?: number }>();
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();
const focused = ref(false);
async function focus() {
  // #ifdef H5
  input.value?.$el.focus();
  // #endif
  // #ifndef H5
  focused.value = false;
  await nextTick();
  focused.value = true;
  // #endif
}
function update(value: string) {
  const clean = props.cropId !== undefined ? value.replace(/\D/g, '') : value;
  emit('update:modelValue', clean);
  return clean;
}
// #ifdef H5
function onInput(event: Event) {
  const element = event.target as HTMLInputElement;
  const value = update(element.value);
  if (value !== element.value) element.value = value;
}
// #endif
defineExpose({ focus, cropId: props.cropId });
</script>

<template>
  <!-- #ifdef H5 -->
  <NativeInput ref="input" type="text" class="market-input" :placeholder="placeholder" :aria-label="ariaLabel" :value="modelValue" :maxlength="maxlength"
    :inputmode="numeric ? 'numeric' : decimal ? 'decimal' : 'text'" autocomplete="off" @input="onInput" />
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <input class="market-input" :placeholder="placeholder" :aria-label="ariaLabel" :type="numeric ? 'number' : decimal ? 'digit' : 'text'" :focus="focused"
    :value="modelValue" :maxlength="maxlength ?? -1" @input="update($event.detail.value)" />
  <!-- #endif -->
</template>
