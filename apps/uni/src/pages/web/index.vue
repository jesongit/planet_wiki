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
</script>

<template>
  <!-- #ifndef H5 -->
  <web-view :src="url" />
  <!-- #endif -->
</template>
