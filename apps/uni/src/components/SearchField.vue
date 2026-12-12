<script setup lang="ts">
// #ifdef H5
import { ref } from "vue";
import { NativeButton, NativeForm, NativeInput } from "./NativeControls";
// #endif

// 微信端让调用方的布局类直接作用在包含输入框和按钮的根节点。
defineOptions({ options: { virtualHost: true } });
defineProps<{
  label: string;
  placeholder?: string;
  inputClass?: string;
  clearable?: boolean;
  clearIcon?: boolean;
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
  <NativeForm class="search-field" :class="{ 'with-clear-icon': clearIcon }" role="search" @submit.prevent="submit(draft)">
    <NativeInput ref="input" :value="draft" class="search-field-input" :class="inputClass ?? 'input-box'"
      :type="clearable ? 'text' : 'search'" :role="clearable ? 'searchbox' : undefined" enterkeyhint="search" :autofocus="autofocus" :aria-label="label"
      :placeholder="placeholder ?? label" @input="updateDraft" @keydown.esc="clearable && !$event.isComposing && (draft || active) && clear()" />
    <NativeButton v-if="clearable && (draft.trim() || active)" class="filter-clear-btn" type="button"
      :aria-label="clearIcon ? '清空搜索' : undefined" @click="clear">{{ clearIcon ? '×' : '清除' }}</NativeButton>
    <NativeButton class="btn btn-primary btn-sm search-submit" type="submit">搜索</NativeButton>
  </NativeForm>
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <view class="search-field" :class="{ 'with-clear-icon': clearIcon }">
    <input v-model="draft" class="search-field-input" :class="inputClass ?? 'input-box'"
      confirm-type="search" :focus="autofocus" :aria-label="label" :placeholder="placeholder ?? label"
      @confirm="submit($event.detail.value)" />
    <button v-if="clearable && (draft.trim() || active)" class="filter-clear-btn"
      :aria-label="clearIcon ? '清空搜索' : undefined" @click="clear">{{ clearIcon ? '×' : '清除' }}</button>
    <button class="btn btn-primary btn-sm search-submit" @click="submit(draft)">搜索</button>
  </view>
  <!-- #endif -->
</template>

<style scoped>
.search-field { display: flex; align-items: center; gap: 8px; min-width: 0; }
.search-field-input { flex: 1; min-width: 0; }
/* #ifdef MP-WEIXIN */
.search-field { box-sizing: border-box; max-width: 100%; }
.search-field .search-field-input { flex: 1 1 0; width: 0; min-width: 0; }
.search-field .filter-clear-btn, .search-field .search-submit {
  display: flex; align-items: center; justify-content: center; flex: none;
  width: auto; min-width: 0; margin: 0; line-height: 1.2; white-space: nowrap;
}
.search-field .search-submit { margin-left: auto; }
.search-field.filter-search-box .search-field-input { height: 30px; }
@media (max-width: 760px) {
  .search-field.filter-search-box { flex-basis: 100%; }
}
/* #endif */
</style>
