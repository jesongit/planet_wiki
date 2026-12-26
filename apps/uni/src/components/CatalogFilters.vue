<script setup lang="ts">
import WikiButton from "./WikiButton.vue";
import { computed, ref, watch } from "vue";
import { buildFilterRows, type OptionCard } from "../../../../src/lib/filter-options";
import { placeholders, searchOnlyKinds } from "../../../../src/lib/filter-config";
import FilterPills from "./FilterPills.vue";
import SearchField from "./SearchField.vue";

defineOptions({ options: { virtualHost: true } });
const props = defineProps<{ kind: string; cards: OptionCard[]; total: number; shown: number }>();
const query = defineModel<string>("query", { required: true });
const list = defineModel<boolean>("list");
const draft = ref(query.value);
watch(query, value => { draft.value = value; });
const values = defineModel<Record<string, string>>("values", { required: true });
const compact = typeof matchMedia !== "function" || matchMedia("(max-width: 760px)").matches;
const expanded = ref(!compact);
const extraDimensions: Record<string, Record<string, string>> = {
  crops: { days: "成熟天数" },
  gathering: { region: "地区" },
  "bazaar-shop": { quality: "品质" },
};
const rows = computed(() => {
  const rows = buildFilterRows(props.kind, props.cards, { extraDimensions: extraDimensions[props.kind] });
  if (props.kind === "furniture") {
    rows.find(row => row.dim === "limits")?.pills.push({ filterKey: "craftable", val: "false", label: "不可制作" });
  }
  if (props.kind === "furniture" || props.kind === "appearance") {
    rows.find(row => row.dim === "sort")?.pills.push({ field: "itemId", val: "itemId", label: "物品编号", dir: "asc", toggleable: true });
  }
  if (props.kind === "cooking") {
    rows.find(row => row.dim === "sort")?.pills.push({ field: "recipeId", val: "recipeId", label: "菜谱编号", dir: "asc", toggleable: true });
  }
  return rows;
});
const canCollapse = computed(() => ["appearance", "furniture", "cooking", "shop"].includes(props.kind) || rows.value.length > 3);
const showRows = computed(() => !canCollapse.value || expanded.value);
const mountRows = computed(() => {
  // #ifdef MP-WEIXIN
  if (!showRows.value) return false;
  // #endif
  return rows.value.length > 0;
});
const activeCount = computed(() => Object.values(values.value).filter(Boolean).length);
const hasFilters = computed(() => Boolean(query.value.trim() || activeCount.value));

function select(patch: Record<string, string>) {
  const next = { ...values.value, ...patch };
  // “可制作”和“不可制作”互斥，多选胶囊把刚点选的值放在末尾。
  if (patch.craftable) next.craftable = patch.craftable.split("、").pop()!;
  values.value = next;
}

function reset() {
  draft.value = query.value = "";
  values.value = {};
}
</script>

<template>
  <div class="toolbar filter-panel catalog-filter-panel" :class="{ 'cooking-filters': kind === 'cooking', 'catalog-filter-simple': ['crops', 'gathering', 'shop', 'neighbors', 'achievements'].includes(kind) }" :data-filters="kind">
    <div class="filter-search-row" :class="{ 'has-query': draft.trim() || query }">
      <SearchField v-model="draft" class="filter-search-box" label="按关键词、ID 或拼音首字母筛选"
        :placeholder="placeholders[kind] ?? '输入关键词筛选...'" clearable :active="Boolean(query)" @submit="query = $event" />
      <div v-if="!searchOnlyKinds.has(kind)" class="filter-quick-tools">
        <slot name="tools" />
        <WikiButton v-if="kind === 'cooking' || kind === 'furniture'" type="button" class="filter-collapse-btn view-toggle"
          :title="list ? '切换为卡片视图' : '切换为列表视图'" @click="list = !list">
          <text class="view-symbol" :class="{ 'as-grid': list }" aria-hidden="true" />{{ list ? '卡片' : '列表' }}
        </WikiButton>
        <WikiButton v-if="canCollapse" type="button" class="filter-collapse-btn" :class="{ 'has-active': !expanded && activeCount }"
          :aria-expanded="expanded" @click="expanded = !expanded">
          {{ expanded ? '收起筛选 ▴' : activeCount ? `展开筛选 (${activeCount}) ▾` : '展开筛选 ▾' }}
        </WikiButton>
        <WikiButton v-if="hasFilters" type="button" class="filter-reset-btn" @click="reset">重置筛选</WikiButton>
        <text class="count-badge" role="status">共 {{ shown }} / {{ total }}</text>
      </div>
    </div>
    <div v-if="mountRows" v-show="showRows" class="filter-collapsible" data-ready>
      <div class="filter-panel-rows">
        <div v-for="row in rows" :key="row.dim" class="filter-group-row" :class="{ 'filter-sort-row': row.dim === 'sort' }">
          <span class="filter-group-label">{{ row.label }}</span>
          <FilterPills :row="row" :hide-dot="kind === 'cooking'" :values="values" @change="select" />
        </div>
      </div>
    </div>
    <view v-if="showRows && $slots.extra" class="catalog-extra catalog-mobile"><slot name="extra" /></view>
    <slot />
  </div>
</template>
