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
</script>

<template><SupplementalCatalog kind="loomix-shopping" :query="query" :anchor="anchor" /></template>
