<script setup lang="ts">
import { ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import WikiLink from '../../components/WikiLink.vue';
import { pageOptions, resolveLegacyPath } from '../../shared/routes';
import { useItemId } from '../../shared/item-uses';

const destination = ref('/gathering/?tool=uses');
let itemId: number | undefined;
onLoad(options => {
  const id = useItemId(pageOptions(options).id);
  itemId = id > 0 ? id : undefined;
  destination.value = '/gathering/?tool=uses' + (itemId ? `&id=${itemId}` : '');
  // #ifdef H5
  window.location.replace(destination.value);
  // #endif
  // #ifndef H5
  uni.redirectTo({ url: resolveLegacyPath(destination.value)! });
  // #endif
});

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from '@dcloudio/uni-app';
import { shareCard, shareTimeline } from '../../shared/weixin-share';
function shareOptions() {
  return { path: '/pages/field/uses', title: '物品用途', query: { id: itemId } };
}
onShareAppMessage(() => shareCard(shareOptions()));
onShareTimeline(() => shareTimeline(shareOptions()));
// #endif
</script>

<template>
  <WikiLink :href="destination" class="wiki-link">前往采集图鉴查询物品用途</WikiLink>
</template>
