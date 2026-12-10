<script setup lang="ts">
import { legacyLink, navigateToLegacy, navigateToUni } from "../shared/routes";

defineOptions({ options: { virtualHost: true } });

const props = defineProps<{ href?: string; uniPath?: string; inline?: boolean }>();
const emit = defineEmits<{ follow: [] }>();

function follow(event?: MouseEvent) {
  if (!props.href || event?.metaKey || event?.ctrlKey || event?.shiftKey || event?.altKey) return;
  event?.preventDefault?.();
  emit("follow");
  if (props.inline) return;
  if (props.uniPath) navigateToUni(props.uniPath);
  else navigateToLegacy(props.href);
}
</script>

<template>
  <!-- #ifdef H5 -->
  <a v-if="href" :href="legacyLink(href)" @click="follow"><slot /></a>
  <view v-else><slot /></view>
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <view :role="href ? 'link' : undefined" @click="follow"><slot /></view>
  <!-- #endif -->
</template>
