<script setup lang="ts">
import { ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import CatalogSets from "../../components/CatalogSets.vue";
import { pageOptions } from "../../shared/routes";
import type { CatalogSet } from "../../shared/catalog";

const sharedSet = ref<CatalogSet>();
const id = ref<number>();
onLoad(options => { id.value = Number(pageOptions(options).id); });

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";
import { asset } from "../../shared/assets";

function shareOptions() {
  const entry = sharedSet.value;
  const shareId = entry?.id ?? id.value ?? 0;
  if (!Number.isSafeInteger(shareId) || shareId <= 0) return { path: "/pages/appearance/sets", title: "服饰套装" };
  const image = entry?.icon || entry?.iconBig || entry?.members.find(member => member.icon)?.icon;
  return {
    path: "/pages/appearance/set-detail", title: entry ? entry.name + " · 服饰套装" : "服饰套装详情",
    query: { id: shareId }, imageUrl: image ? asset(image) : undefined,
  };
}
onShareAppMessage(() => shareCard(shareOptions()));
onShareTimeline(() => shareTimeline(shareOptions()));
// #endif
</script>

<template>
  <CatalogSets v-if="id !== undefined" kind="appearance" :set-id="id" @resolved="sharedSet = $event" />
</template>
