<script setup lang="ts">
import { ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import WikiLink from '../../components/WikiLink.vue';
import { pageOptions } from '../../shared/routes';
import { friendDestination } from './lib/friends';

const destination = ref(friendDestination({}));
onLoad(options => {
  destination.value = friendDestination(pageOptions(options));
  // #ifdef H5
  window.location.replace(destination.value.web);
  // #endif
  // #ifdef MP-WEIXIN
  uni.redirectTo({ url: destination.value.mini });
  // #endif
});
// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from '@dcloudio/uni-app';
import { shareCard, shareTimeline } from '../../shared/weixin-share';
function shareOptions() {
  return { path: '/pages/field/friends', title: '友邻来信', query: { id: destination.value.id } };
}
onShareAppMessage(() => shareCard(shareOptions()));
onShareTimeline(() => shareTimeline(shareOptions()));
// #endif
</script>

<template>
  <WikiLink class="wiki-link" :href="destination.web">前往友邻档案查看来信</WikiLink>
</template>
