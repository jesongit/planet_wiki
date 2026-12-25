<script setup lang="ts">
import { onLoad } from '@dcloudio/uni-app';
import { pageOptions } from '../../shared/routes';

// 换季清单已下线；旧分享链接原样替换为普通生物图鉴，仅保留未标记筛选。
const path = '/pages/creatures/index';
let query = '';
onLoad(options => {
  const { missing } = pageOptions(options);
  query = missing === '1' ? '?missing=1' : '';
  // #ifdef H5
  window.location.replace('/creatures/' + query);
  // #endif
  // #ifdef MP-WEIXIN
  uni.redirectTo({ url: path + query });
  // #endif
});
// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from '@dcloudio/uni-app';
import { shareCard, shareTimeline } from '../../shared/weixin-share';
const shareOptions = () => ({ path, title: '动物图鉴', query: { missing: query ? 1 : undefined } });
onShareAppMessage(() => shareCard(shareOptions()));
onShareTimeline(() => shareTimeline(shareOptions()));
// #endif
</script>

<template><view /></template>
