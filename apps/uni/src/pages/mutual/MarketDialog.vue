<script setup lang="ts">
defineOptions({ options: { virtualHost: true } });
import { asset } from "../../shared/assets";
import WikiButton from "../../components/WikiButton.vue";
import WikiImage from "../../components/WikiImage.vue";
import WikiDialog from "../../components/WikiDialog.vue";

const props = defineProps<{ panel: string; title: string; hint: string; busy?: boolean }>();
const emit = defineEmits<{ close: [] }>();
function dismiss() {
  // 桌面发布表单沿用显式关闭，避免误触遮罩或 Esc 丢失草稿。
  // #ifdef H5
  if (props.panel !== 'crop-replace') return;
  // #endif
  if (!props.busy) emit('close');
}
function blockSearch(event: KeyboardEvent) {
  // #ifdef H5
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    event.stopPropagation();
  }
  // #endif
}
</script>

<template>
  <WikiDialog panel-class="market-dialog" :panel="panel" :title="title" :busy="busy" @close="dismiss">
    <view class="journal-panel market-dialog-panel" @keydown="blockSearch">
      <view class="journal-panel-header">
        <view>
          <view class="journal-panel-title-row">
            <WikiImage class="official-star-bullet" :src="asset('official/star-brown.png')" alt="" mode="aspectFit" />
            <text :id="panel + '-title'" role="heading" class="market-dialog-title">{{ title }}</text>
            <slot name="title-action" />
          </view>
          <view class="journal-panel-hint">{{ hint }}</view>
        </view>
        <WikiButton class="icon-btn" type="button" aria-label="关闭" data-market-close :disabled="busy" @click="emit('close')">✕</WikiButton>
      </view>
      <view class="market-dialog-body"><slot /></view>
    </view>
  </WikiDialog>
</template>
