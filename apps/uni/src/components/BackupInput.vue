<script setup lang="ts">
import { computed, ref } from "vue";
import { CODE_PATTERN, SHARE_CODE_LENGTH } from "../../../../src/lib/journal-backup.ts";
// #ifdef H5
import { NativeInput } from "./NativeControls";
// #endif

defineOptions({ options: { virtualHost: true } });
const props = defineProps<{ modelValue: string; disabled: boolean }>();
const emit = defineEmits<{
  'update:modelValue': [value: string];
  pasteBackup: [value: string];
  confirm: [];
}>();
const focused = ref(false);
const cursor = ref(0);
const cells = computed(() => Array.from({ length: SHARE_CODE_LENGTH }, (_, index) => ({
  index,
  value: index === SHARE_CODE_LENGTH - 1 ? props.modelValue.slice(index) : props.modelValue[index],
  active: focused.value && index === Math.min(cursor.value, SHARE_CODE_LENGTH - 1),
})));

function cleanCode(value: string) {
  return value.replace(/[^A-Za-z0-9_-]/g, "").slice(0, SHARE_CODE_LENGTH);
}

// #ifdef H5
const fileInput = ref<InstanceType<typeof NativeInput>>();
function openFile(onChange: (event: Event) => void) {
  const field = fileInput.value?.$el as HTMLInputElement | undefined;
  if (!field) return;
  field.onchange = onChange;
  field.click();
}
defineExpose({ openFile });

function selectCode(event: Event) {
  const field = event.target as HTMLInputElement;
  focused.value = true;
  cursor.value = field.selectionStart ?? field.value.length;
}
function readCode(event: Event) {
  const field = event.target as HTMLInputElement;
  const clean = cleanCode(field.value);
  if (field.value !== clean) {
    const position = cleanCode(field.value.slice(0, field.selectionStart ?? field.value.length)).length;
    field.value = clean;
    field.setSelectionRange(position, position);
  }
  emit('update:modelValue', clean);
  selectCode(event);
}
function pasteCode(event: ClipboardEvent) {
  const value = event.clipboardData?.getData('text/plain').trim();
  if (!value) return;
  event.preventDefault();
  if (!CODE_PATTERN.test(value)) {
    emit('pasteBackup', value);
    return;
  }
  (event.target as HTMLInputElement).value = value;
  emit('update:modelValue', value);
  cursor.value = value.length;
}
// #endif

// #ifndef H5
type KeyboardEvent = { detail: { value: string; cursor?: number } };
function focusCode() {
  focused.value = true;
  cursor.value = props.modelValue.length;
}
function inputCode(event: KeyboardEvent) {
  const { value, cursor: position } = event.detail;
  const clean = cleanCode(value);
  cursor.value = position == null || position < 0 ? clean.length : cleanCode(value.slice(0, position)).length;
  emit('update:modelValue', clean);
  if (value !== clean) return clean;
}
function confirmCode(event: KeyboardEvent) {
  inputCode(event);
  emit('confirm');
}
// #endif
</script>

<template>
  <view class="backup-code-field">
    <view class="backup-code-cells" aria-hidden="true">
      <view v-for="cell in cells" :key="cell.index" class="backup-code-cell"
        :class="{ 'is-focused': cell.active, 'is-long': cell.value && cell.value.length > 1 }">{{ cell.value }}</view>
    </view>
    <!-- #ifdef H5 -->
    <NativeInput :value="modelValue" class="backup-code-input" type="text" autocomplete="one-time-code" autocapitalize="off" :spellcheck="false"
      aria-label="输入六位分享码或粘贴导入链接" title="输入六位分享码或粘贴导入链接" :disabled="disabled"
      @input="readCode" @paste="pasteCode" @focus="selectCode" @blur="focused = false"
      @select="selectCode" @keyup="selectCode" @click="selectCode" @keydown.enter.prevent="emit('confirm')" />
    <NativeInput ref="fileInput" type="file" accept=".json,application/json" hidden />
    <!-- #endif -->
    <!-- #ifndef H5 -->
    <input :value="modelValue" class="backup-code-input" type="text" aria-label="输入六位分享码" :maxlength="SHARE_CODE_LENGTH"
      :disabled="disabled" confirm-type="done" @input="inputCode" @focus="focusCode" @blur="focused = false" @confirm="confirmCode" />
    <!-- #endif -->
  </view>
</template>
