<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { canPublishConsignment, DEFAULT_CONSIGNMENT_CATEGORY, type ConsignmentItem } from "../../../../src/lib/consignment";
import { createConsignmentEditor } from "../../../../src/scripts/consignment-editor";
import { MarketApiError, publishConsignments, updateConsignment, type OwnedConsignment } from "../shared/market-api";
import MarketCombobox from "./MarketCombobox.vue";
import MarketDialog from "./MarketDialog.vue";
import MarketProfileFields from "./MarketProfileFields.vue";
import { NativeButton } from "./NativeControls";

const props = defineProps<{ items: readonly ConsignmentItem[]; period: string; editing?: OwnedConsignment }>();
const emit = defineEmits<{ close: []; published: [listings: OwnedConsignment[]]; refresh: [] }>();
const profile = ref<InstanceType<typeof MarketProfileFields>>();
const picker = ref<InstanceType<typeof MarketCombobox>>();
const rows = ref<HTMLElement>();
const category = ref(DEFAULT_CONSIGNMENT_CATEGORY);
const available = computed(() => props.items.filter(canPublishConsignment));
const categories = computed(() => [...new Set(available.value.map(item => item.category))].sort((a, b) => a.localeCompare(b, "zh-CN")));
const options = computed(() => available.value.filter(item => item.category === category.value)
  .map(item => ({ value: item.id, label: item.name, icon: item.icon, qualityRank: item.qualityRank })));
const editors = new Set<ReturnType<typeof createConsignmentEditor>>();
const error = ref("");
const busy = ref(false);

function selectCategory(value: string) {
  category.value = value;
  picker.value?.focus();
}

function addItem(id: number) {
  if (editors.size >= 30) {
    error.value = "单次最多发布 30 条寄售";
    return;
  }
  const item = available.value.find(item => item.id === id)!;
  const editor = createConsignmentEditor(item, undefined, () => {
    editor.row.remove();
    editors.delete(editor);
    picker.value?.focus();
  }, false);
  editors.add(editor);
  rows.value?.append(editor.row);
  error.value = "";
}

onMounted(() => {
  if (!props.editing) return;
  const item = available.value.find(row => row.id === props.editing?.entry.itemId)!;
  const editor = createConsignmentEditor(item, props.editing.entry, undefined, false);
  editors.add(editor);
  rows.value?.append(editor.row);
});

async function submit() {
  if (busy.value) return;
  error.value = "";
  const owner = props.editing?.profile ?? profile.value?.validate();
  if (!owner) return;
  if (!editors.size) {
    error.value = "请先选择寄售物品";
    picker.value?.focus();
    return;
  }
  const entries = [];
  for (const editor of editors) {
    const draft = editor.read();
    if (!draft) return;
    entries.push(draft);
  }
  busy.value = true;
  try {
    if (props.editing) {
      const { listing } = await updateConsignment(props.editing, entries[0]);
      emit("published", [{ ...listing, editToken: props.editing.editToken }]);
    } else {
      const { listings } = await publishConsignments({ period: props.period, profile: owner, entries });
      profile.value?.save(owner);
      emit("published", listings);
    }
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "寄售请求失败";
    if (profile.value && cause instanceof MarketApiError && cause.field && ["nick", "starCode", "uid"].includes(cause.field)) {
      profile.value?.showError(message, cause.field);
    } else {
      error.value = message;
    }
    if (cause instanceof MarketApiError && cause.code === "PERIOD_CHANGED") emit("refresh");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <MarketDialog panel="market-consignment-publish" :title="editing ? '修改寄售' : '发布寄售'" hint="搜索商品，选择可售数量和单价。" :busy="busy" @close="emit('close')">
    <p v-if="editing" class="journal-panel-hint">{{ [editing.profile.nick, editing.profile.starCode, editing.profile.uid].filter(Boolean).join(' · ') }}</p>
    <MarketProfileFields v-else ref="profile" />
    <div v-if="!editing" class="market-consignment-picker">
      <div class="filter-group-pills" role="group" aria-label="寄售商品分类">
        <NativeButton v-for="option in categories" :key="option" type="button" class="filter-pill"
          :class="{ active: category === option }" :aria-pressed="category === option" @click="selectCategory(option)">{{ option === 'Diy素材' ? '其他' : option }}</NativeButton>
      </div>
      <MarketCombobox ref="picker" :items="options" :max-results="available.length" label="选择寄售物品" placeholder="搜索物品名或拼音首字母…" name-only @select="addItem" />
    </div>
    <div ref="rows" class="market-consignment-editor" />
    <div class="market-actions">
      <NativeButton class="btn-storybook btn-storybook-yellow" type="button" :disabled="busy" @click="submit">{{ busy ? '提交中…' : editing ? '保存修改' : '发布寄售' }}</NativeButton>
      <p class="market-status" role="status">{{ error }}</p>
    </div>
  </MarketDialog>
</template>

<style scoped>
.market-status { color: var(--coral-ink); }
</style>
