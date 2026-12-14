<script setup lang="ts">
import { shallowRef } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import CatalogPage from "../../components/CatalogPage.vue";
import { pageOptions } from "../../shared/routes";

const options = shallowRef<Record<string, string | undefined>>();
onLoad(params => { options.value = pageOptions(params); });

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

function shareOptions() {
  const { page, focus, anchor } = options.value ?? {};
  const item = Number(focus ?? /^item-(\d+)$/.exec(anchor ?? "")?.[1]);
  return {
    path: "/pages/appearance/index", title: "服饰图鉴",
    query: {
      page: page === "all" || /^[1-9]\d*$/.test(page ?? "") ? page : undefined,
      focus: Number.isSafeInteger(item) && item > 0 ? item : undefined,
    },
  };
}
onShareAppMessage(() => shareCard(shareOptions()));
onShareTimeline(() => shareTimeline(shareOptions()));
// #endif
</script>

<template>
  <CatalogPage v-if="options" kind="appearance" :options="options" />
</template>
