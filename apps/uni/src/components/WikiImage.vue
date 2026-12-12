<script setup lang="ts">
defineOptions({ options: { virtualHost: true } });
const props = defineProps<{
  src?: string;
  alt?: string;
  mode?: string;
  loading?: 'lazy' | 'eager';
  srcset?: string;
  sizes?: string;
  fetchpriority?: 'high' | 'low' | 'auto';
}>();
const emit = defineEmits<{ error: [event: Event]; load: [event: Event] }>();

import { computed, getCurrentInstance, onMounted, ref, watch, useAttrs } from 'vue';
// #ifdef H5
import { firstIconFor } from '../shared/first-icons.ts';
import { thumbnailFor } from '../shared/thumbnails.ts';
const attrs = useAttrs();
const failedSrc = ref<string>();
function webSrc() {
  const url = props.src;
  if (!url || props.srcset || failedSrc.value === url) return url;
  const classes = String(attrs.class ?? '').split(/\s+/);
  if (classes.includes('set-cover-img')) return firstIconFor(url) ?? url;
  if (classes.some(c => ['catalog-icon', 'pill-icon', 'ingredient-image', 'market-orb-image', 'dish-image', 'wiki-thumb', 'search-entry-icon'].includes(c))) {
    return firstIconFor(url) ?? thumbnailFor(url);
  }
  return url;
}
function webError(event: Event) {
  if (webSrc() !== props.src) failedSrc.value = props.src;
  else emit('error', event);
}
// #endif
// #ifdef MP-WEIXIN
import { bindImage, localIcon, type ImageScope } from '../shared/image-source.ts';

const instance = getCurrentInstance()?.proxy as { $scope?: ImageScope } | null;
const imageSrc = ref<string>();
const mounted = ref(false);
const local = computed(() => localIcon(instance?.$scope, props.src));
let binding: ReturnType<typeof bindImage> | undefined;
onMounted(() => { mounted.value = true; });
// 本地命中在 setup 首次渲染前绑定。仅远程图需要等待原生节点挂载。
watch(() => [props.src, props.loading, props.fetchpriority, local.value || mounted.value], (_, __, cleanup) => {
  if (!local.value && !mounted.value) return;
  binding = bindImage(instance?.$scope, props, src => { imageSrc.value = src; });
  cleanup(binding.stop);
}, { immediate: true });
function imageError(event: Event) {
  if (binding && !binding.handleError()) emit('error', event);
}
// #endif
</script>

<template>
  <!-- #ifdef H5 -->
  <img :src="webSrc()" :alt="alt ?? ''" :loading="loading" :srcset="srcset" :sizes="sizes" :fetchpriority="fetchpriority"
    decoding="async" @error="webError" @load="$emit('load', $event)" />
  <!-- #endif -->
  <!-- #ifdef MP-WEIXIN -->
  <image webp class="wiki-native-image" :src="imageSrc" :aria-label="alt" :mode="mode || 'aspectFit'" :lazy-load="loading === 'lazy' && !local"
    @error="imageError" @load="$emit('load', $event)" />
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <!-- #ifndef MP-WEIXIN -->
  <image webp :src="src" :aria-label="alt" :mode="mode || 'aspectFit'" :lazy-load="loading === 'lazy'"
    @error="$emit('error', $event)" @load="$emit('load', $event)" />
  <!-- #endif -->
  <!-- #endif -->
</template>
