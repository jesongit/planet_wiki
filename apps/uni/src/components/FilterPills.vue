<script setup lang="ts">
import { computed } from "vue";
import type { FilterRowData, PillData } from "../../../../src/lib/filter-options";
import { filterPillActive, filterPillLabel, filterPillValue } from "../shared/filters";

defineOptions({ options: { virtualHost: true } });
type Pill = PillData & { filterKey?: string };
const props = defineProps<{ row: FilterRowData; values: Record<string, string>; hideDot?: boolean }>();
const emit = defineEmits<{ change: [patch: Record<string, string>] }>();

// 合并行的“全部”只重置本行各维度，普通行沿用原有单维度逻辑。
const limitKeys = computed(() => props.row.dim === "limits"
  ? [...new Set(props.row.pills.map((pill: Pill) => pill.filterKey).filter((key): key is string => Boolean(key)))]
  : []);
const buttons = computed(() => props.row.pills.map((pill: Pill) => {
  const key = pill.filterKey ?? props.row.dim;
  const active = key === "limits" ? !limitKeys.value.some(dim => props.values[dim]) : filterPillActive(pill, props.values[key]);
  return { pill, key, id: `${key}:${pill.val}`, active, label: filterPillLabel(pill, props.values[key]) };
}));

function select(key: string, pill: Pill) {
  emit("change", key === "limits"
    ? Object.fromEntries(limitKeys.value.map(dim => [dim, ""]))
    : { [key]: filterPillValue(pill, props.values[key]) });
}
</script>

<template>
  <view class="filter-group-pills" :class="{ 'is-many': row.many }" role="group" :aria-label="row.aria">
    <button v-for="button in buttons" :key="button.id" type="button" class="filter-pill"
      :class="{ active: button.active }" :aria-pressed="button.active" @click="select(button.key, button.pill)">
      <i v-if="!hideDot && button.pill.dot" class="tier-dot" :class="button.pill.dot" />
      <span>{{ button.label }}</span>
    </button>
  </view>
</template>
