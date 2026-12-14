<script setup lang="ts">
import { onLoad } from "@dcloudio/uni-app";
import { ref } from "vue";
import WikiShell from "../../components/WikiShell.vue";
import MarketBoard from "../../components/MarketBoard.vue";
import { shopFiltersFromOptions, type ShopFilters } from "../../shared/market-api";
import { pageOptions } from "../../shared/routes";

const filters = ref<ShopFilters>();
onLoad(options => {
  const initial = shopFiltersFromOptions(pageOptions(options));
  // #ifdef H5
  filters.value = initial;
  // #endif
  // #ifndef H5
  const query = Object.entries(initial).filter(([, value]) => value !== undefined)
    .map(([key, value]) => `&${key}=${encodeURIComponent(String(value))}`).join("");
  uni.redirectTo({ url: "/pages/mutual/index?anchor=shop" + query, fail: () => { filters.value = initial; } });
  // #endif
});

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

const marketShare = () => ({
  path: "/pages/mutual/index",
  title: "格连商店",
  query: { "market-tab": "shop" },
});
onShareAppMessage(() => shareCard(marketShare()));
onShareTimeline(() => shareTimeline(marketShare()));
// #endif
</script>

<template>
  <WikiShell active="/mutual/shop/">
    <MarketBoard v-if="filters" channel="shop" :initial-shop-filters="filters" />
  </WikiShell>
</template>
