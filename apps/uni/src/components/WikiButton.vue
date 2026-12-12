<script setup lang="ts">
// #ifdef H5
import { NativeButton } from './NativeControls';
// #endif
defineOptions({ options: { virtualHost: true } });
defineProps<{ disabled?: boolean; type?: 'button' | 'submit' | 'reset'; title?: string }>();
defineEmits<{ click: [event: MouseEvent] }>();
</script>

<template>
  <!-- #ifdef H5 -->
  <NativeButton :type="type || 'button'" :title="title" :disabled="disabled" @click="$emit('click', $event)"><slot /></NativeButton>
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <button :disabled="disabled" :form-type="type === 'button' ? undefined : type" :aria-label="title"
    @click="!disabled && $emit('click', $event)"><slot /></button>
  <!-- #endif -->
</template>
