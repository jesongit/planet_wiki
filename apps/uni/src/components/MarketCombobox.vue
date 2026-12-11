<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { createCombobox, type ComboOption } from "../../../../src/scripts/market-shared";

const props = defineProps<{ items: ComboOption[]; label: string; placeholder: string; nameOnly?: boolean; describedBy?: string; maxResults?: number }>();
const emit = defineEmits<{ select: [id: number] }>();
const root = ref<HTMLElement>();
let combo: ReturnType<typeof createCombobox>;
onMounted(() => {
  combo = createCombobox({ ...props, onSelect: id => {
    if (id === undefined) return;
    combo.set(undefined);
    emit("select", id);
  } });
  if (props.describedBy) combo.input.setAttribute("aria-describedby", props.describedBy);
  root.value!.append(combo.root);
});
watch(() => props.items, items => combo?.setOptions(items));
onBeforeUnmount(() => combo?.close());
defineExpose({ focus: () => combo.input.focus() });
</script>

<template><div ref="root" /></template>
