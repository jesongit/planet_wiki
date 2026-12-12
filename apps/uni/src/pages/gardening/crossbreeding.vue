<script setup lang="ts">
import { onLoad } from "@dcloudio/uni-app";
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
import { pageOptions, resolveLegacyPath } from "../../shared/routes";

onLoad(options => {
  // #ifndef H5
  const { anchor } = pageOptions(options);
  const url = resolveLegacyPath("/gardening/cultivation/#" + (anchor || "flowers"))!.replace("#", "?anchor=");
  uni.redirectTo({ url });
  // #endif
});
</script>

<template>
  <WikiShell active="/gardening/cultivation/">
    <WikiLink href="/gardening/cultivation/#flowers" class="wiki-link">前往种植培育</WikiLink>
  </WikiShell>
</template>
