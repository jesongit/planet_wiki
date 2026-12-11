<script setup lang="ts">
import { asset } from "../shared/assets";
import type { CatalogItem, CatalogKind } from "../shared/catalog";

defineProps<{ item: CatalogItem; kind: CatalogKind }>();
</script>

<template>
  <div v-if="item.mats?.length" class="mat-list">
    <span v-for="mat in item.mats" :key="mat.id" class="mat-pill mat-pill-sm">
      <img v-if="mat.icon" class="pill-icon" :src="asset(mat.icon)" alt="" loading="lazy" />
      {{ mat.name }} <strong>×{{ mat.qty }}</strong>
    </span>
  </div>
  <p v-if="item.acquire?.length || item.acquirePending || item.source" class="card-source-line acquire-line">
    <span v-if="item.acquire?.length || (!item.acquire && item.source)" :title="item.shopTitle" :tabindex="item.shopTitle ? 0 : undefined">
      获取：{{ item.acquire?.join('；') || item.source }}
    </span>
    <br v-if="item.acquire?.length && item.acquirePending" />
    <span v-if="item.acquirePending" class="acquire-pending">{{ kind === 'appearance' ? '待补录' : '获取方式待确认' }}</span>
  </p>
</template>

<style scoped>
.acquire-line { margin-top: 4px; overflow-wrap: anywhere; }
.acquire-line [tabindex] { cursor: help; }
.acquire-pending { opacity: .85; }
</style>
