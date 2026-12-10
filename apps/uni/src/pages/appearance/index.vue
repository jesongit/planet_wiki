<script setup lang="ts">
import { shallowRef } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import CatalogPage from "../../components/CatalogPage.vue";
import { pageOptions } from "../../shared/routes";

const options = shallowRef<Record<string, string | undefined>>();
onLoad(params => { options.value = pageOptions(params); });
</script>

<template>
  <CatalogPage v-if="options" kind="appearance" :options="options" />
</template>
