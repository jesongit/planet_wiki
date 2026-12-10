<script setup lang="ts">
defineProps<{ name: string }>();
// #ifdef H5
const paths: Record<string, string> = {
  search: "M20 20l-4-4M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z",
  check: "M20 6 9 17l-5-5",
  wishlist: "m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z",
  materials: "M3 10h18l-2.2 8a2 2 0 0 1-1.9 1.5H7.1A2 2 0 0 1 5.2 18L3 10Zm4 0 3-5m7 5-3-5m-5 8 .6 3m5.4-3-.6 3",
  backup: "M12 3v12m-4-4 4 4 4-4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3",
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
  qq: "M21 17c0-2-1.2-4-2.4-6.5V9a6.6 6.6 0 0 0-13.2 0v1.5C4.2 13 3 15 3 17c0 1.8 1.1 2 2.4.6.4 1.1 1.1 2.1 2.1 2.8-1.5.7-1.4 1.7.6 1.7H16c2 0 2.1-1 .6-1.7a6.5 6.5 0 0 0 2.1-2.8C20 19 21 18.8 21 17Z",
};
// #endif
// #ifndef H5
const symbols: Record<string, string> = {
  search: "⌕", check: "✓", wishlist: "☆", materials: "▤", backup: "⇩", progress: "▣", creatures: "♧",
  flowers: "❀", "crop-variants": "♧", cooking: "♨", furniture: "▣", appearance: "♢", shop: "▤", gem: "◇",
  bilibili: "哔", github: "GH",
};
// #endif
</script>

<template>
  <!-- #ifdef H5 -->
  <svg class="control-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
    stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path :d="paths[name]" />
  </svg>
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <text class="control-icon" aria-hidden="true">{{ symbols[name] }}</text>
  <!-- #endif -->
</template>
