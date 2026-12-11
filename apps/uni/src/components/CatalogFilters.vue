<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { buildFilterRows, type OptionCard, type PillData } from "../../../../src/lib/filter-options";
import { placeholders } from "../../../../src/lib/filter-config";
import { filterPillActive, filterPillLabel, filterPillValue } from "../shared/filters";
import SearchField from "./SearchField.vue";

const props = defineProps<{ kind: string; cards: OptionCard[]; total: number; shown: number }>();
const query = defineModel<string>("query", { required: true });
const draft = ref(query.value);
watch(query, value => { draft.value = value; });
const values = defineModel<Record<string, string>>("values", { required: true });
const expanded = ref(!matchMedia("(max-width: 760px)").matches);
const rows = computed(() => buildFilterRows(props.kind, props.cards));
const canCollapse = computed(() => ["appearance", "furniture", "shop"].includes(props.kind) || rows.value.length > 3);
const activeCount = computed(() => Object.values(values.value).filter(Boolean).length);
const hasFilters = computed(() => Boolean(query.value.trim() || Object.values(values.value).some(Boolean)));

function select(dim: string, pill: PillData) {
  values.value = { ...values.value, [dim]: filterPillValue(pill, values.value[dim]) };
}

function reset() {
  draft.value = query.value = "";
  values.value = {};
}
</script>

<template>
  <div class="toolbar filter-panel" :data-filters="kind">
    <div class="filter-search-row">
      <SearchField v-model="draft" class="filter-search-box" label="按关键词、ID 或拼音首字母筛选"
        :placeholder="placeholders[kind] ?? '输入关键词筛选...'" clearable :active="Boolean(query)" @submit="query = $event" />
      <div class="filter-quick-tools">
        <slot name="tools" />
        <button v-if="canCollapse" type="button" class="filter-collapse-btn" :class="{ 'has-active': !expanded && activeCount }"
          :aria-expanded="expanded" @click="expanded = !expanded">
          {{ expanded ? '收起筛选 ▴' : activeCount ? `展开筛选 (${activeCount}) ▾` : '展开筛选 ▾' }}
        </button>
        <button v-if="hasFilters" type="button" class="filter-reset-btn" @click="reset">重置筛选</button>
        <output class="count-badge">共 {{ shown }} / {{ total }}</output>
      </div>
    </div>
    <div v-if="rows.length" v-show="!canCollapse || expanded" class="filter-collapsible" data-ready>
      <div class="filter-panel-rows">
        <div v-for="row in rows" :key="row.dim" class="filter-group-row" :class="{ 'filter-sort-row': row.dim === 'sort' }">
          <span class="filter-group-label">{{ row.label }}</span>
          <div class="filter-group-pills" :class="{ 'is-many': row.many }" role="group" :aria-label="row.aria">
            <button v-for="pill in row.pills" :key="pill.val" type="button" class="filter-pill"
              :class="{ active: filterPillActive(pill, values[row.dim]) }" :aria-pressed="filterPillActive(pill, values[row.dim])" @click="select(row.dim, pill)">
              <i v-if="pill.dot" class="tier-dot" :class="pill.dot" />
              <span>{{ filterPillLabel(pill, values[row.dim]) }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
    <slot />
  </div>
</template>
