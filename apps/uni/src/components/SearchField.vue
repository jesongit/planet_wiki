<script setup lang="ts">
// #ifdef H5
import { ref } from "vue";
import { NativeButton, NativeForm, NativeInput } from "./NativeControls";
// #endif

defineProps<{
  label: string;
  placeholder?: string;
  inputClass?: string;
  clearable?: boolean;
  active?: boolean;
  autofocus?: boolean;
}>();
const draft = defineModel<string>({ required: true });
const emit = defineEmits<{ submit: [query: string] }>();

// #ifdef H5
const input = ref<InstanceType<typeof NativeInput>>();
function updateDraft(event: Event) {
  draft.value = (event.target as HTMLInputElement).value;
}
// #endif

function submit(value: string) {
  emit("submit", value.trim());
}

function clear() {
  draft.value = "";
  submit("");
  // #ifdef H5
  input.value?.$el.focus();
  // #endif
}
</script>

<template>
  <!-- #ifdef H5 -->
  <NativeForm class="search-field" role="search" @submit.prevent="submit(draft)">
    <NativeInput ref="input" :value="draft" class="search-field-input" :class="inputClass ?? 'input-box'"
      type="search" enterkeyhint="search" :autofocus="autofocus" :aria-label="label"
      :placeholder="placeholder ?? label" @input="updateDraft" />
    <NativeButton v-if="clearable && (draft.trim() || active)" class="filter-clear-btn" type="button" @click="clear">清除</NativeButton>
    <NativeButton class="btn btn-primary btn-sm search-submit" type="submit">搜索</NativeButton>
  </NativeForm>
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <view class="search-field">
    <input v-model="draft" class="search-field-input" :class="inputClass ?? 'input-box'"
      confirm-type="search" :focus="autofocus" :aria-label="label" :placeholder="placeholder ?? label"
      @confirm="submit($event.detail.value)" />
    <button v-if="clearable && (draft.trim() || active)" class="filter-clear-btn" @click="clear">清除</button>
    <button class="btn btn-primary btn-sm search-submit" @click="submit(draft)">搜索</button>
  </view>
  <!-- #endif -->
</template>

<style scoped>
.search-field { display: flex; align-items: stretch; gap: 8px; min-width: 0; }
.search-field-input { flex: 1; min-width: 0; }
</style>
