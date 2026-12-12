<script setup lang="ts">
import { onMounted, ref } from 'vue';

defineOptions({ options: { virtualHost: true } });
const props = defineProps<{ panel: string; title: string; busy?: boolean; drawer?: boolean; panelClass?: string }>();
const emit = defineEmits<{ close: [] }>();
// #ifdef H5
const dialog = ref<HTMLDialogElement>();
onMounted(() => dialog.value?.showModal());
// #endif
function dismiss() {
  if (!props.busy) emit('close');
}
</script>

<template>
  <!-- #ifdef H5 -->
  <dialog ref="dialog" :class="panelClass" :data-panel="drawer || panel === 'announcement' ? undefined : panel" :aria-label="title"
    :aria-busy="busy" @click.self="dismiss" @cancel.prevent="dismiss" @close="emit('close')"><slot /></dialog>
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <view :class="drawer ? 'mobile-drawer' : 'wiki-modal-backdrop'">
    <view class="wiki-shade" @click.stop="dismiss" @touchmove.stop.prevent />
    <view :class="[drawer ? 'mobile-drawer-panel' : 'wiki-modal', panelClass]" :data-panel="panel" role="dialog" aria-modal="true"
      :aria-label="title" @click.stop><slot /></view>
  </view>
  <!-- #endif -->
</template>
