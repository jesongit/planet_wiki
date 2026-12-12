<script setup lang="ts">
import { ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import SupplementalCatalog from "../../components/SupplementalCatalog.vue";
import { supplementalCatalogs, type SupplementalCatalogKind } from "../../../../../src/lib/supplemental-catalogs";
import { pageOptions } from "../../shared/routes";

const query = ref("");
const anchor = ref("");
const kind = ref<SupplementalCatalogKind>();
onLoad(options => {
  const params = pageOptions(options);
  query.value = params.q ?? "";
  anchor.value = params.anchor ?? "";
  kind.value = supplementalCatalogs.find(({ kind }) => kind === params.view)?.kind ?? "gift-boxes";
});
</script>

<template><SupplementalCatalog v-if="kind" :key="kind" :kind="kind" :query="query" :anchor="anchor" /></template>
