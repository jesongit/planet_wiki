<script setup lang="ts">
import { ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import CatalogSets from "../../components/CatalogSets.vue";
import { pageOptions } from "../../shared/routes";

const id = ref<number>();
onLoad(options => { id.value = Number(pageOptions(options).id); });
</script>

<template>
  <CatalogSets v-if="id !== undefined" kind="appearance" :set-id="id" />
</template>
