<script setup lang="ts">
import WikiImage from "./WikiImage.vue";
import { asset } from "../shared/assets";
import { computed } from "vue";
import type { CatalogDetail, CatalogItem, CatalogKind } from "../shared/catalog";

const props = defineProps<{ item: CatalogItem; kind: CatalogKind; detail?: CatalogDetail; fallbackSource?: string }>();
const source = computed(() => props.item.acquire?.join("；") || (!props.item.acquire && props.item.source)
  || (props.item.acquirePending ? undefined : props.fallbackSource));
const mats = computed(() => props.detail?.mats ?? props.item.mats ?? []);
</script>

<template>
  <view v-if="mats.length" class="mat-list">
    <view v-for="mat in mats" :key="mat.id" class="mat-pill mat-pill-sm">
      <WikiImage loading="lazy" v-if="mat.icon" class="pill-icon" :src="asset(mat.icon)" alt="" mode="aspectFit" />
      <text>{{ mat.name }}</text><strong class="wiki-bold">×{{ mat.qty }}</strong>
    </view>
  </view>
  <p v-if="source || item.acquirePending" class="card-source-line acquire-line">
    <span v-if="source" class="acquire-text" :title="item.shopTitle" :tabindex="item.shopTitle ? 0 : undefined">
      获取：{{ source }}
    </span>
    <span v-if="item.acquirePending" class="acquire-text is-pending">{{ kind === 'appearance' ? '待补录' : '获取方式待确认' }}</span>
  </p>
</template>

<style scoped>
.acquire-line { margin-top: 4px; overflow-wrap: anywhere; }
.acquire-line [tabindex] { cursor: help; }
.acquire-text.is-pending { display: block; opacity: .85; }
</style>
