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
</script>

<template>
  <WikiShell v-if="fallback" active="/mutual/crops/"><MarketBoard channel="crops" /></WikiShell>
</template>
