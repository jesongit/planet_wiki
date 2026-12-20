<script setup lang="ts">
import { ref, shallowRef } from 'vue';
import { loadVersionedData } from '../shared/data';
import type { Flower, GardeningData } from '../shared/gardening';
import FlowerCard from './FlowerCard.vue';
import WikiDialog from './WikiDialog.vue';
import WikiButton from './WikiButton.vue';

const props = defineProps<{ materialId: number; flower?: Flower }>();
const emit = defineEmits<{ close: [] }>();
const selected = shallowRef(props.flower);
const failed = ref(false);
// 内嵌入口直接复用列表中的原始记录，独立专题按需读取图鉴。
async function load() {
  failed.value = false;
  try {
    const data = await loadVersionedData<GardeningData>('gardening');
    selected.value = data.flowers.find(row => row.materialId === props.materialId);
    failed.value = !selected.value;
  } catch { failed.value = true; }
}
if (!selected.value) void load();
</script>

<template>
  <WikiDialog panel="flower-card" title="花卉图鉴" @close="emit('close')">
    <view class="journal-panel wiki-stack">
      <view class="journal-panel-header">
        <strong>花卉图鉴</strong>
        <WikiButton class="icon-btn" title="关闭花卉图鉴" aria-label="关闭花卉图鉴" @click="emit('close')">✕</WikiButton>
      </view>
      <view v-if="selected" class="compact-grid flower-cards" style="grid-template-columns: minmax(0, 1fr)">
        <FlowerCard :flower="selected" />
      </view>
      <view v-else-if="failed" class="wiki-row" role="status">
        <text>暂时无法读取这朵花的资料</text>
        <WikiButton class="wiki-button" @click="load">重试</WikiButton>
      </view>
      <text v-else role="status">正在读取花卉资料…</text>
    </view>
  </WikiDialog>
</template>
