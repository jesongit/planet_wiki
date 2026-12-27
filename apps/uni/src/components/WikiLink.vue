<script setup lang="ts">
import { inject } from 'vue';
import { previewKey } from '../shared/card-preview';
import { navigateToLegacy, navigateToUni } from "../shared/routes";
// #ifndef H5
import { copyShare } from "../shared/copy-share";
// #endif

defineOptions({ options: { virtualHost: true } });

const props = defineProps<{
  href?: string; uniPath?: string; inline?: boolean; menu?: boolean;
  target?: string; rel?: string; miniCopyLabel?: string;
}>();
const preview = inject(previewKey, undefined);
const emit = defineEmits<{ follow: [] }>();

function follow(event?: MouseEvent) {
  if (!props.href || event?.metaKey || event?.ctrlKey || event?.shiftKey || event?.altKey) return;
  // #ifdef H5
  if (props.target === '_blank') return;
  // #endif
  event?.preventDefault?.();
  // 搜索、菜单和显式页内操作沿用各自的导航逻辑。
  if (!props.inline && !props.uniPath && !props.menu && preview?.(props.href)) return;
  emit("follow");
  if (props.inline) return;
  if (props.uniPath) navigateToUni(props.uniPath, props.menu);
  else navigateToLegacy(props.href, props.menu);
}
</script>

<template>
  <!-- #ifdef H5 -->
  <a v-if="href" :href="href" :target="target" :rel="rel" @click="follow"><slot /></a>
  <view v-else><slot /></view>
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <button v-if="miniCopyLabel && href" :aria-label="miniCopyLabel" @click="copyShare(href)"><slot /></button>
  <view v-else class="wiki-anchor" :role="href ? 'link' : undefined" @click="follow"><slot /></view>
  <!-- #endif -->
</template>
