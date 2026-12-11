<script setup lang="ts">
import { onMounted, ref } from "vue";
import { asset } from "../shared/assets";
import { NativeButton } from "./NativeControls";

const props = defineProps<{ panel: string; title: string; hint: string; busy?: boolean }>();
const emit = defineEmits<{ close: [] }>();
const dialog = ref<HTMLDialogElement>();
onMounted(() => dialog.value?.showModal());
function blockSearch(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    event.stopPropagation();
  }
}
</script>

<template>
  <dialog ref="dialog" class="market-dialog" :data-panel="props.panel" :aria-labelledby="props.panel + '-title'"
    @cancel.prevent @keydown="blockSearch" @close="emit('close')">
    <div class="journal-panel">
      <header class="journal-panel-header">
        <div>
          <div class="journal-panel-title-row">
            <img class="official-star-bullet" :src="asset('official/star-brown.png')" alt="" />
            <h2 :id="props.panel + '-title'">{{ props.title }}</h2>
            <slot name="title-action" />
          </div>
          <p class="journal-panel-hint">{{ props.hint }}</p>
        </div>
        <NativeButton class="icon-btn" type="button" aria-label="关闭" data-market-close :disabled="busy" @click="dialog?.close()">✕</NativeButton>
      </header>
      <div class="market-dialog-body"><slot /></div>
    </div>
  </dialog>
</template>
