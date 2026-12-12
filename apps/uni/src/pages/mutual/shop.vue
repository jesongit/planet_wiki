<script setup lang="ts">
import { onLoad } from "@dcloudio/uni-app";
import { ref } from "vue";
import WikiShell from "../../components/WikiShell.vue";
import MarketBoard from "../../components/MarketBoard.vue";
import { shopFiltersFromOptions, type ShopFilters } from "../../shared/market-api";
import { pageOptions } from "../../shared/routes";

const filters = ref<ShopFilters>();
onLoad(options => { filters.value = shopFiltersFromOptions(pageOptions(options)); });
</script>

<template>
  <WikiShell active="/mutual/shop/">
    <MarketBoard v-if="filters" channel="shop" :initial-shop-filters="filters" />
  </WikiShell>
</template>
