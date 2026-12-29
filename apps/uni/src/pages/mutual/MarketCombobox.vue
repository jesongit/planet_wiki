<script setup lang="ts">
defineOptions({ options: { virtualHost: true } });
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { ComboOption } from "../../../../../src/scripts/market-shared";
// #ifndef H5
import { computed } from "vue";
import { matchesTerms, searchTerms } from "../../shared/search";
import IndexPicker from "../../components/IndexPicker.vue";
import MarketInput from "../../components/MarketInput.vue";
// #endif
// #ifdef H5
import { createCombobox } from "../../../../../src/scripts/market-shared";
// #endif

const props = defineProps<{ items: ComboOption[]; label: string; placeholder: string; nameOnly?: boolean; describedBy?: string; maxResults?: number }>();
const emit = defineEmits<{ select: [id: number] }>();
// #ifdef H5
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
// #endif
// #ifndef H5
const query = ref("");
const searchInput = ref<InstanceType<typeof MarketInput>>();
const matches = computed(() => {
  const terms = searchTerms(query.value);
  return props.items.filter(item => matchesTerms(terms, item.label, props.nameOnly ? '' : item.value, props.nameOnly ? '' : item.keywords));
});
const labels = computed(() => matches.value.map(item => item.label + ' #' + item.value));
function pick(index: number) {
  const item = matches.value[index];
  if (!item) return;
  query.value = '';
  emit('select', item.value);
}
// #endif
function focus() {
  // #ifdef H5
  combo.input.focus();
  // #endif
  // #ifndef H5
  searchInput.value?.focus();
  // #endif
}
defineExpose({ focus });
</script>

<template>
  <!-- #ifdef H5 -->
  <div ref="root" />
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <view class="market-combo">
    <MarketInput ref="searchInput" v-model="query" :placeholder="placeholder" :aria-label="label" />
    <IndexPicker :model-value="-1" :options="labels" :label="label" :placeholder="labels.length ? label : '没有匹配的物品'" @update:model-value="pick" />
  </view>
  <!-- #endif -->
</template>
