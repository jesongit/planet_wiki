<script setup lang="ts">
import { computed } from "vue";
import { isWishlisted, toggleWishlist, type Wish } from "../shared/journal";
import WikiIcon from "./WikiIcon.vue";

const props = defineProps<{ wish: Wish }>();
const checked = computed(() => isWishlisted(props.wish.kind, props.wish.id));
const title = computed(() => checked.value ? "已加入心愿单" : "加入心愿单");
</script>

<template>
  <button type="button" class="entry-icon-btn star-btn is-wish" :class="{ 'is-active': checked }"
    :aria-pressed="checked" :aria-label="title" :title="title" @click.stop="toggleWishlist(wish)">
    <WikiIcon name="wishlist" />
  </button>
</template>
