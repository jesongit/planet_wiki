<script setup lang="ts">
import CatalogSets from "../../components/CatalogSets.vue";

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

const shareOptions = { path: "/pages/furniture/sets", title: "家具套装" };
onShareAppMessage(() => shareCard(shareOptions));
onShareTimeline(() => shareTimeline(shareOptions));
// #endif
</script>

<template>
  <CatalogSets kind="furniture" />
</template>
