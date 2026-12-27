<script setup lang="ts">
import WikiIcon from './WikiIcon.vue';
import { COMMUNITY } from '../../../../src/lib/site';
defineOptions({ options: { virtualHost: true } });
defineProps<{ showNumber?: boolean }>();
const { group } = COMMUNITY;
// #ifdef H5
const action = '一键加入 Q 群';
// #endif
// #ifndef H5
const action = '复制交流 QQ 群号';
const copy = () => uni.setClipboardData({ data: group });
// #endif
</script>

<template>
  <!-- #ifdef H5 -->
  <a :href="COMMUNITY.href" target="_blank" rel="noopener noreferrer" :title="action + group" :aria-label="action + group">
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <button @click="copy" :aria-label="action + group">
  <!-- #endif -->
    <WikiIcon name="qq" /><text v-if="showNumber">{{ action }} {{ group }}</text>
  <!-- #ifndef H5 -->
  </button>
  <!-- #endif -->
  <!-- #ifdef H5 -->
  </a>
  <!-- #endif -->
</template>
