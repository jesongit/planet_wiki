<script setup lang="ts">
import { asset } from "../shared/assets";
import { computed } from "vue";
import type { CatalogDetail, CatalogItem, CatalogKind } from "../shared/catalog";

const props = defineProps<{ item: CatalogItem; kind: CatalogKind; detail?: CatalogDetail }>();
const mats = computed(() => props.detail?.mats ?? props.item.mats ?? []);
</script>

<template>
  <view v-if="mats.length" class="mat-list">
    <text v-for="mat in mats" :key="mat.id" class="mat-pill mat-pill-sm">
      <!-- #ifdef H5 -->
      <img v-if="mat.icon" class="pill-icon" :src="asset(mat.icon)" alt="" loading="lazy" />
      <!-- #endif -->
      <!-- #ifndef H5 -->
      <image v-if="mat.icon" class="pill-icon" :src="asset(mat.icon)" mode="aspectFit" />
      <!-- #endif -->
      {{ mat.name }} <strong>×{{ mat.qty }}</strong>
    </text>
  </view>
  <p v-if="item.acquire?.length || item.acquirePending || item.source" class="card-source-line acquire-line">
    <span v-if="item.acquire?.length || (!item.acquire && item.source)" class="acquire-text" :title="item.shopTitle" :tabindex="item.shopTitle ? 0 : undefined">
      获取：{{ item.acquire?.join('；') || item.source }}
    </span>
    <br v-if="item.acquire?.length && item.acquirePending" />
    <span v-if="item.acquirePending" class="acquire-text is-pending">{{ kind === 'appearance' ? '待补录' : '获取方式待确认' }}</span>
  </p>
</template>

<style scoped>
.acquire-line { margin-top: 4px; overflow-wrap: anywhere; }
.acquire-line [tabindex] { cursor: help; }
.acquire-text.is-pending { opacity: .85; }
</style>
