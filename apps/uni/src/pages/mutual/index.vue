<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { marketHref, marketTabs as tabs } from "../../../../../src/lib/navigation";
import WikiButton from "../../components/WikiButton.vue";
import ConsignmentBoard from "../../components/ConsignmentBoard.vue";
import MarketBoard from "../../components/MarketBoard.vue";
import WikiShell from "../../components/WikiShell.vue";
import { shopFiltersFromOptions, type ShopFilters } from "../../shared/market-api";
import { pageOptions } from "../../shared/routes";

const channel = ref("crops");
const shopFilters = ref<ShopFilters>();
function syncChannel(options?: Record<string, string | undefined>) {
  const params = pageOptions(options);
  shopFilters.value = shopFiltersFromOptions(params);
  channel.value = tabs.find(([id]) => id === params.anchor)?.[0]
    ?? tabs.find(([id]) => id === params["market-tab"])?.[0] ?? "crops";
}

function selectChannel(id: string) {
  channel.value = id;
  // #ifdef H5
  window.history.pushState(window.history.state, "", "#" + id);
  // #endif
}

onLoad(syncChannel);
// #ifdef H5
const syncHash = () => syncChannel();
onMounted(() => window.addEventListener("hashchange", syncHash));
onUnmounted(() => window.removeEventListener("hashchange", syncHash));
// #endif

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

const marketShare = () => ({
  path: "/pages/mutual/index",
  title: tabs.find(([id]) => id === channel.value)?.[1] ?? "市场",
  query: { "market-tab": channel.value },
});
onShareAppMessage(() => shareCard(marketShare()));
onShareTimeline(() => shareTimeline(marketShare()));
// #endif
</script>

<template>
  <WikiShell :active="marketHref(channel)">
    <view class="market-switcher">
      <view class="guide-switcher" role="group" aria-label="市场分类">
        <WikiButton v-for="tab in tabs" :key="tab[0]" class="guide-switcher-tab" type="button" :class="{ active: channel === tab[0] }"
          :aria-pressed="channel === tab[0]" @click="selectChannel(tab[0])">{{ tab[1] }}</WikiButton>
      </view>
      <view class="market-share-note">
        <text class="market-share-note-full">您的每一次分享，都能帮助本站获取更多的发布数据，互利互惠，感谢共建的每一位用户！</text>
        <text class="market-share-note-short">感谢分享与共建！</text>
      </view>
    </view>
    <MarketBoard v-if="channel === 'crops'" channel="crops" />
    <ConsignmentBoard v-else-if="channel === 'consignments'" />
    <MarketBoard v-else channel="shop" :initial-shop-filters="shopFilters" />
  </WikiShell>
</template>

<style scoped>
.market-switcher { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 8px; margin-bottom: 10px; }
.guide-switcher {
  display: flex; flex-wrap: wrap; gap: .2rem; width: fit-content; margin: 0; padding: .22rem;
  border: 1px solid var(--line-soft); border-radius: 12px; background: var(--paper-warm);
}
.guide-switcher-tab {
  padding: .4rem .75rem; background: transparent; color: var(--ink-muted);
  border: 0; border-radius: 8px; font-size: inherit; line-height: 1.5;
}
.guide-switcher-tab.active { background: var(--paper-card); color: var(--ink); font-weight: 700; box-shadow: 0 1px 3px #0002; }
.market-share-note { font-weight: 700; margin: 0; color: var(--ink-2); font-size: 12px; line-height: 1.4; text-align: right; }
.market-share-note-short { display: none; }
@media (max-width: 760px) {
  .market-share-note { text-wrap: balance; }
  .market-share-note-full { display: none; }
  .market-share-note-short { display: inline; }
}
@media (max-width: 374px) {
  .market-switcher { grid-template-columns: 1fr; gap: 4px; }
}
</style>
