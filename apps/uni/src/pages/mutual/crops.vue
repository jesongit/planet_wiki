<script setup lang="ts">
import WikiShell from "../../components/WikiShell.vue";
import MarketBoard from "../../components/MarketBoard.vue";
import { ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
const fallback = ref(true);
// #ifndef H5
fallback.value = false;
onLoad(() => uni.redirectTo({ url: "/pages/mutual/index?anchor=crops", fail: () => { fallback.value = true; } }));
// #endif

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

const marketShare = () => ({
  path: "/pages/mutual/index",
  title: "今日菜价",
  query: { "market-tab": "crops" },
});
onShareAppMessage(() => shareCard(marketShare()));
onShareTimeline(() => shareTimeline(marketShare()));
// #endif
</script>

<template>
  <WikiShell v-if="fallback" active="/mutual/crops/"><MarketBoard channel="crops" /></WikiShell>
</template>
