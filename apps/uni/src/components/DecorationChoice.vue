<script setup lang="ts">
import { computed } from "vue";
// #ifdef H5
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { createCombobox, el } from "../../../../src/scripts/market-shared";
// #endif
import type { DecorationChoice } from "../shared/decoration";

defineOptions({ options: { virtualHost: true, styleIsolation: "apply-shared" } });
const props = defineProps<{ label: string; placeholder: string; options: DecorationChoice[]; modelValue?: number }>();
const emit = defineEmits<{ "update:modelValue": [value: number | undefined] }>();
// #ifdef H5
const root = ref<HTMLElement>();
const optionsById = computed(() => new Map(props.options.map(option => [option.value, option])));
let combo: ReturnType<typeof createCombobox>;

onMounted(() => {
  combo = createCombobox({
    label: props.label, placeholder: props.placeholder, items: props.options,
    maxResults: props.options.length, minPopupWidth: 310,
    renderOptionDetail: ({ value }) => {
      const { status, matchTitle, price } = optionsById.value.get(value)!;
      if (!status && !price) return null;
      const detail = el("span", "design-option-detail");
      if (status) {
        const badge = el("span", `tag tag-xs tag-${status.tone}`, status.label);
        badge.title = matchTitle;
        detail.append(badge);
      }
      if (price) {
        const amount = el("span", "design-option-price", price);
        amount.title = "格连商店参考价";
        detail.append(amount);
      }
      return detail;
    },
    onSelect: value => emit("update:modelValue", value),
  });
  combo.set(props.modelValue);
  combo.input.addEventListener("focus", () => combo.input.select());
  root.value!.append(combo.root);
});

watch(() => props.modelValue, value => {
  if (combo.get() !== value) combo.set(value);
});
onBeforeUnmount(() => combo?.close());

function expand() {
  combo.input.focus();
  combo.open();
}
// #endif
// #ifndef H5
const index = computed(() => props.options.findIndex(option => option.value === props.modelValue));
const labels = computed(() => ["未选择", ...props.options.map(option => option.pickerLabel)]);
// #endif
</script>

<template>
  <!-- #ifdef H5 -->
  <div class="design-picker" :class="{ 'has-selection': modelValue !== undefined }">
    <div ref="root" />
    <button v-if="modelValue !== undefined" type="button" class="design-control design-clear"
      :aria-label="'清除选择 · ' + label" @click="emit('update:modelValue', undefined)">×</button>
    <button type="button" class="design-control" :aria-label="'展开选项 · ' + label" @click="expand">▾</button>
  </div>
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <picker class="native-picker" mode="selector" :range="labels" :value="index + 1" :aria-label="label"
    @change="emit('update:modelValue', options[Number($event.detail.value) - 1]?.value)">
    <view class="native-picker-face" role="button">
      <text class="native-picker-value">{{ options[index]?.label ?? placeholder }}</text>
      <text class="native-picker-arrow">▾</text>
    </view>
  </picker>
  <!-- #endif -->
</template>

<style scoped>
.design-picker { position: relative; min-width: 0; }
/* #ifdef H5 */
.design-picker :deep(.market-combo-input) {
  display: block; height: calc(var(--design-control-height) - 2px); padding: 0 1.6rem 0 0;
  background: transparent; box-shadow: none; text-overflow: ellipsis; font-size: inherit;
}
.design-picker :deep(.market-combo-input::placeholder) { color: var(--ink); opacity: 1; }
.design-picker.has-selection :deep(.market-combo-input) { padding-right: 3.1rem; }
.design-control {
  position: absolute; inset: 0 0 0 auto; width: 1.5rem;
  display: flex; align-items: center; justify-content: center; margin: 0; padding: 0; line-height: 1;
  background: transparent; border: 0; color: var(--ink-muted); font-size: 1rem; cursor: pointer;
}
.design-control::after {
  border: 0;
}
.design-clear { right: 1.5rem; }
.design-picker :deep(.market-combo-option) { min-height: 34px; font-size: .95rem; }
.design-picker :deep(.market-combo-option > span:not(.market-quality-icon, .design-option-detail)) {
  flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.design-picker :deep(.design-option-detail) { display: grid; flex: none; justify-items: end; gap: 2px; }
.design-picker :deep(.design-option-price) {
  color: var(--ink-muted); font-size: .75rem; font-variant-numeric: tabular-nums; white-space: nowrap;
}
@media (max-width: 640px) {
  .design-picker { font-size: 16px; }
  .design-picker :deep(.market-combo-option) { min-height: 40px; }
}
/* #endif */
</style>
