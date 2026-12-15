<script setup lang="ts">
import { hasItemUses } from '../shared/item-uses';

defineOptions({ options: { virtualHost: true } });
defineProps<{ id: number }>();
const emit = defineEmits<{ open: [id: number] }>();
</script>

<template>
  <button v-if="hasItemUses(id)" type="button" class="entry-icon-btn item-uses-button" title="查看物品用途"
    aria-label="查看物品用途" aria-haspopup="dialog" @click.stop.prevent="emit('open', id)">?</button>
</template>

<style scoped>
.entry-icon-btn.item-uses-button { color: var(--ink); background: var(--yellow-soft); box-shadow: inset 0 0 0 1px var(--note-yellow-deep); border-radius: 50%; font-size: 15px; font-weight: 900; line-height: 1; }
.item-uses-button:hover, .item-uses-button:focus-visible { background: var(--yellow); color: #493c2e; }
.item-uses-button:focus-visible { outline: 2px solid var(--blue-ink); outline-offset: 1px; }
</style>
