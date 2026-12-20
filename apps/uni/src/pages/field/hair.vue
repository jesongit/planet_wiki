<script setup lang="ts">
import { ref } from 'vue';
import FlowerCardDialog from '../../components/FlowerCardDialog.vue';
import WikiShell from '../../components/WikiShell.vue';
import GuideTools from '../../components/GuideTools.vue';
import './data';

const flowerId = ref(0);

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from '@dcloudio/uni-app';
import { shareCard, shareTimeline } from '../../shared/weixin-share';
const shareOptions = { path: '/pages/field/hair', title: '染发与花材' };
onShareAppMessage(() => shareCard(shareOptions));
onShareTimeline(() => shareTimeline(shareOptions));
// #endif
</script>

<template>
  <WikiShell active="/guides/hair/">
    <GuideTools kind="hair" @select="flowerId = $event" />
    <FlowerCardDialog v-if="flowerId" :key="flowerId" :material-id="flowerId" @close="flowerId = 0" />
  </WikiShell>
</template>
