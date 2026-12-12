<script setup lang="ts">
import { computed } from "vue";
import { islandResourceColors, type IslandResource } from "../../../../src/lib/starsea-travel";
import WikiLink from "./WikiLink.vue";

const props = defineProps<{ group: keyof typeof islandResourceColors; items?: IslandResource[]; theme?: string }>();
const specialty = computed(() => props.group === "plants" ? props.theme?.replace(/^覆雪\./, "") : undefined);
</script>

<template>
  <view v-if="items?.length" class="travel-resources">
    <WikiLink v-for="(item, index) in items" :key="index" :href="item.href" :title="item.detail" class="tag tag-xs"
      :class="specialty && item.name.includes(specialty) ? 'travel-specialty' : 'tag-' + islandResourceColors[group]">
      {{ item.name }}{{ item.quantity === undefined ? "" : " ×" + item.quantity }}
    </WikiLink>
  </view>
  <text v-else>—</text>
</template>

<style scoped>
.travel-resources { display: flex; flex-wrap: wrap; gap: 4px; }
.tag { white-space: nowrap; text-decoration: none; }
.travel-specialty.tag { background: #a63812; color: #fff8ef; font-weight: 800; }
:global([data-theme="night"]) .travel-specialty.tag { background: #ffad70; color: #451c0d; }
/* #ifdef H5 */
a:is(:hover, :focus-visible) { text-decoration: underline; text-underline-offset: .14em; }
/* #endif */
</style>
