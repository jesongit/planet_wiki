<script setup lang="ts">
import { ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import SupplementalCatalog from "../../components/SupplementalCatalog.vue";
import { pageOptions } from "../../shared/routes";

const query = ref("");
const anchor = ref("");
onLoad(options => {
  const params = pageOptions(options);
  query.value = params.q ?? "";
  anchor.value = params.anchor ?? "";
});

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

const shareOptions = { path: "/pages/design-cards/index", title: "创想卡" };
onShareAppMessage(() => shareCard(shareOptions));
onShareTimeline(() => shareTimeline(shareOptions));
// #endif
</script>

<template><SupplementalCatalog kind="design-cards" :query="query" :anchor="anchor" /></template>
