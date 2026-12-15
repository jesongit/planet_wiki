<script setup lang="ts">
import { onLoad } from '@dcloudio/uni-app';
import { pageOptions } from '../../shared/routes';
import { seasonQuery } from '../../shared/catalog-season';

const path = '/pages/creatures/index';
let query = seasonQuery({}, true);
onLoad(options => {
  query = seasonQuery(pageOptions(options), true);
  const suffix = '?' + Object.entries(query).map(([key, value]) => `${key}=${value}`).join('&');
  // #ifdef H5
  window.location.replace('/creatures/' + suffix);
  // #endif
  // #ifdef MP-WEIXIN
  uni.redirectTo({ url: path + suffix });
  // #endif
});
// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from '@dcloudio/uni-app';
import { shareCard, shareTimeline } from '../../shared/weixin-share';
const shareOptions = () => ({ path, title: '生物图鉴 · 换季清单', query });
onShareAppMessage(() => shareCard(shareOptions()));
onShareTimeline(() => shareTimeline(shareOptions()));
// #endif
</script>

<template><view /></template>
