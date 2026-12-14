<script setup lang="ts">
import { ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { legacyOrigin, pageOptions } from "../../shared/routes";

const url = ref(legacyOrigin);

onLoad(options => {
  const target = pageOptions(options).url;
  if (target && /^https:\/\//.test(target)) url.value = target;
  // #ifdef H5
  window.location.replace(url.value);
  // #endif
});

// #ifdef MP-WEIXIN
import { onShareAppMessage } from "@dcloudio/uni-app";
import { shareCard } from "../../shared/weixin-share";

onShareAppMessage(() => shareCard({ path: "/pages/index/index", title: "星布谷星笺" }));
// #endif
</script>

<template>
  <!-- #ifndef H5 -->
  <web-view :src="url" />
  <!-- #endif -->
</template>
