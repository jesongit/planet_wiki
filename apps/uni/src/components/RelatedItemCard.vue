<script setup lang="ts">
import { shallowRef, ref, watch } from 'vue';
import CatalogCard from './CatalogCard.vue';
import { loadChunk, loadVersionedData } from '../shared/data';
import { loadRelatedItem, type RelatedCard } from '../shared/related-item';

const props = defineProps<{ href: string; name?: string }>();
const item = shallowRef<RelatedCard>();
const status = ref('');
watch(() => [props.href, props.name] as const, async ([href, name], _, onCleanup) => {
  let active = true;
  onCleanup(() => { active = false; });
  item.value = undefined;
  status.value = '正在加载图鉴…';
  try {
    const result = await loadRelatedItem(href, name, loadVersionedData, loadChunk);
    if (!active) return;
    item.value = result;
    if (!result) status.value = '当前图鉴中未找到该条目';
  } catch {
    if (active) status.value = '图鉴加载失败，请稍后重试';
  }
}, { immediate: true });
</script>

<template>
  <CatalogCard v-if="item" :name="item.name" :icon="item.icon" :tier="item.tier" :tags="item.tags">
    <view v-for="detail in item.details" :key="detail.label" class="related-detail">
      <text class="related-label">{{ detail.label }}</text><text>{{ detail.value }}</text>
    </view>
    <view v-if="item.desc" class="related-desc">{{ item.desc }}</view>
  </CatalogCard>
  <view v-else class="related-status">{{ name ? name + ' · ' : '' }}{{ status }}</view>
</template>

<style scoped>
.related-detail, .related-desc, .related-status { line-height: 1.65; font-size: 14px; overflow-wrap: anywhere; }
.related-detail { display: flex; gap: 12px; }
.related-label { flex: none; min-width: 3em; font-weight: 600; }
.related-label, .related-desc, .related-status { color: var(--ink-2); }
.related-status { padding: 16px; text-align: center; }
</style>
