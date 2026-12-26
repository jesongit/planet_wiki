<script setup lang="ts">
import { holdUpdates } from '../shared/updates';
import { onMounted, onScopeDispose, provide, ref } from 'vue';
import CardPreview from './CardPreview.vue';
import { provideCardPreview } from '../shared/card-preview';
provide('insideWikiDialog', true);
const current = provideCardPreview();

defineOptions({ options: { virtualHost: true } });
const props = defineProps<{ panel: string; title: string; busy?: boolean; drawer?: boolean; panelClass?: string; previewHref?: string }>();
if (/^(market-|crop-replace|backup|materials|progress)/.test(props.panel)) onScopeDispose(holdUpdates());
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
  <dialog ref="dialog" :class="panelClass" :data-panel="drawer || panel === 'announcement' ? undefined : panel" :aria-label="current ? '图鉴卡片' : title"
    :aria-busy="busy" @click.self="dismiss" @cancel.prevent="dismiss" @close="emit('close')">
    <CardPreview v-if="current || previewHref" :href="current || previewHref || ''" :back="!!current" @return="current = ''" @close="dismiss" />
    <slot v-else /></dialog>
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <view :class="drawer ? 'mobile-drawer' : 'wiki-modal-backdrop'">
    <view class="wiki-shade" @click.stop="dismiss" @touchmove.stop.prevent />
    <view :class="[drawer ? 'mobile-drawer-panel' : 'wiki-modal', panelClass]" :data-panel="panel" role="dialog" aria-modal="true"
      :aria-label="current ? '图鉴卡片' : title" @click.stop>
    <CardPreview v-if="current || previewHref" :href="current || previewHref || ''" :back="!!current" @return="current = ''" @close="dismiss" />
    <slot v-else /></view>
  </view>
  <!-- #endif -->
</template>
