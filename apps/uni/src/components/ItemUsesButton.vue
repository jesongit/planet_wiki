<script setup lang="ts">
import { hasItemUses } from '../shared/item-uses';

defineOptions({ options: { virtualHost: true } });
defineProps<{ id: number }>();
const emit = defineEmits<{ open: [id: number] }>();
</script>

<template>
  <button v-if="hasItemUses(id)" type="button" hover-class="none" class="entry-icon-btn item-uses-button" title="查看物品用途"
    aria-label="查看物品用途" aria-haspopup="dialog" @click.stop.prevent="emit('open', id)">?</button>
</template>

<style scoped>
.entry-icon-btn.item-uses-button {
  color: var(--ink-2);
  background: transparent;
  border: 0;
  box-shadow: none;
  font-size: 15px;
  font-weight: 600;
  line-height: 1;
  transform: none;
}
.item-uses-button::after { display: none; border: 0; }
.item-uses-button:focus-visible { outline: 2px solid var(--blue-ink); outline-offset: 1px; }
</style>
