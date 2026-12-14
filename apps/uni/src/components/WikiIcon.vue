<script setup lang="ts">
defineProps<{ name: string }>();
defineOptions({ options: { virtualHost: true } });
const paths: Record<string, string> = {
  trash: "M3 6h18M9 6V3h6v3M5 6l1 13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-13M10 10v7m4-7v7",
  bell: "M6 10a6 6 0 0 1 12 0c0 3.2.6 4.6 1.4 5.6.4.5.1 1.4-.7 1.4H5.3c-.8 0-1.1-.9-.7-1.4C5.4 14.6 6 13.2 6 10ZM10 20a2.2 2.2 0 0 0 4 0",
  up: "M12 19V5m-6 6 6-6 6 6",
  check: "M20 6 9 17l-5-5",
  progress: "M5 3h14v18H5zM8 8h8m-8 4h8m-8 4h5",
  creatures: "M12 12c-2 0-4 2-4 4s2 3 4 3 4-1 4-3-2-4-4-4ZM5 10v1m4-5v1m6-1v1m4 3v1",
  flowers: "M10 7a3 3 0 1 1 4 0 3 3 0 1 1 1 4 3 3 0 1 1-6 0 3 3 0 1 1 1-4ZM12 14v8m0-4 4-2m-4 3-4-2",
  "crop-variants": "M12 21V7M12 8c-3.2 0-5-1.8-5-5 3.2 0 5 1.8 5 5Zm0 0c3.2 0 5-1.8 5-5-3.2 0-5 1.8-5 5ZM12 13c-3.2 0-5-1.8-5-5 3.2 0 5 1.8 5 5Zm0 0c3.2 0 5-1.8 5-5-3.2 0-5 1.8-5 5Z",
  cooking: "M4 11h16v3a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6v-3ZM2.5 11h19M8 8c0-1.5 2-1.5 2-3M12 8c0-1.5 2-1.5 2-3M16 8c0-1.5 2-1.5 2-3",
  furniture: "M7 11V4h10v7M5 11h14v4H5zM6 15v6m12-6v6",
  appearance: "M8.5 4 4 7l2 3.5 2.5-1.5V20h7V9l2.5 1.5L20 7l-4.5-3a3.5 3.5 0 0 1-7 0Z",
  shop: "M4 10v10h16V10M3 10l2-5h14l2 5ZM9 20v-5h6v5M3 10v2a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0v-2",
  gem: "m3 9 4-5h10l4 5-9 11L3 9Zm0 0h18M7 4l5 16 5-16",
  bilibili: "M7.5 4.5 10 7m6.5-2.5L14 7M7 7h10a3.5 3.5 0 0 1 3.5 3.5V16a3.5 3.5 0 0 1-3.5 3.5H7A3.5 3.5 0 0 1 3.5 16v-5.5A3.5 3.5 0 0 1 7 7Zm1.2 5.2 1.8-.8m5.8.8-1.8-.8m-3.6 3.8a2 2 0 0 0 3.2 0",
  github: "M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2c.1-.3.6-1.5-.1-3.2 0 0-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1c-.7 1.7-.2 2.9-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21",
};
// #ifndef H5
const miniPaths: Record<string, string> = {
  search: "M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm2 9-3.5-3.5",
  materials: "M3 10h18l-2.2 8a2 2 0 0 1-1.9 1.5H7.1A2 2 0 0 1 5.2 18L3 10Zm4 0 3-5m7 5-3-5m-5 8 .6 3m5.4-3-.6 3",
  backup: "M12 3v12m-4-4 4 4 4-4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3",
  qq: "M4.5 10C4 3 7.8 0 12 0s8 3 7.5 10c3 7 3.5 11 .5 7q-1 3-3 4c6 3 0 3-5 2-5 1-11 1-5-2q-2-1-3-4c-3 4-2.5 0 .5-7Z",
};
import { svgMask } from "../shared/mini-icon";
function iconMask(name: string) {
  return svgMask(miniPaths[name] ?? paths[name], name === "qq", name === "search" ? 2.4 : 1.9);
}
// #endif
</script>

<template>
  <!-- #ifdef H5 -->
  <template v-if="name === 'search'">
    <svg
      viewBox="0 0 24 24"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      stroke-width="2.4"
      stroke-linecap="round"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  </template>
  <template v-else-if="name === 'materials'">
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M3 10h18l-2.2 8a2 2 0 0 1-1.9 1.5H7.1A2 2 0 0 1 5.2 18L3 10Zm4 0 3-5m7 5-3-5m-5 8 .6 3m5.4-3-.6 3" />
    </svg>
  </template>
  <template v-else-if="name === 'backup'">
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3v12m-4-4 4 4 4-4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
    </svg>
  </template>
  <template v-else-if="name === 'qq'">
    <svg role="img" viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true">
      <path d="M21.395 15.035a40 40 0 0 0-.803-2.264l-1.079-2.695c.001-.032.014-.562.014-.836C19.526 4.632 17.351 0 12 0S4.474 4.632 4.474 9.241c0 .274.013.804.014.836l-1.08 2.695a39 39 0 0 0-.802 2.264c-1.021 3.283-.69 4.643-.438 4.673.54.065 2.103-2.472 2.103-2.472 0 1.469.756 3.387 2.394 4.771-.612.188-1.363.479-1.845.835-.434.32-.379.646-.301.778.343.578 5.883.369 7.482.189 1.6.18 7.14.389 7.483-.189.078-.132.132-.458-.301-.778-.483-.356-1.233-.646-1.846-.836 1.637-1.384 2.393-3.302 2.393-4.771 0 0 1.563 2.537 2.103 2.472.251-.03.581-1.39-.438-4.673" />
    </svg>
  </template>
  <svg v-else class="control-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
    stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path :d="paths[name]" />
  </svg>
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <view class="control-icon mini-icon" :style="iconMask(name)" aria-hidden="true" />
  <!-- #endif -->
</template>
