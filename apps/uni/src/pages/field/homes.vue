<script setup lang="ts">
import WikiShell from '../../components/WikiShell.vue';
import GuideTools from '../../components/GuideTools.vue';
import './data';

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from '@dcloudio/uni-app';
import { shareCard, shareTimeline } from '../../shared/weixin-share';
const shareOptions = { path: '/pages/field/homes', title: '房屋升级与评分' };
onShareAppMessage(() => shareCard(shareOptions));
onShareTimeline(() => shareTimeline(shareOptions));
// #endif
</script>

<template>
  <WikiShell active="/guides/homes/">
    <GuideTools kind="homes" />
  </WikiShell>
</template>
