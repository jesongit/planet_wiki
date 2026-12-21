<script lang="ts">
import MarketInput from "./MarketInput.vue";
import WikiButton from "./WikiButton.vue";
import WikiDialog from "./WikiDialog.vue";
import WikiImage from "./WikiImage.vue";
import WikiLink from "./WikiLink.vue";

export default { components: { MarketInput, WikiButton, WikiDialog, WikiImage, WikiLink } };
</script>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { labels, shortLink, validJournalProfile, type JournalBackup } from "../../../../src/lib/journal-backup.ts";
import { profileText, uploadNotice } from "../../../../src/scripts/journal-backup-client.ts";
import { catalogSearchHref } from "../../../../src/lib/catalog-search.ts";
import { materialsShareText } from "../../../../src/lib/wiki-share-text";
import { copyShare } from "../shared/copy-share";
import { asset } from "../shared/assets";
import { loadManifest, loadVersionedData } from "../shared/data";
import { collectionProgress, type CollectionMetric } from "../shared/home";
import {
  clearCraftBag, journalSnapshot, prepareJournalImport, resolveShareInput, resolveUidBackup, restoreJournal, setCraftBagQty, state, summarizeBackup, uploadJournalBackup,
} from "../shared/journal";
import { readJournalProfile, saveJournalProfile } from "../shared/market-profile";
import type { CatalogItem } from "../shared/catalog";

type JournalSection = "progress" | "materials" | "backup";
const props = defineProps<{ metrics: CollectionMetric[]; initialImport?: string; section: JournalSection }>();
const emit = defineEmits<{ close: []; finishImport: [] }>();
const pending = ref<JournalBackup>();
const mode = ref<"merge" | "replace">("merge");
const section = computed(() => props.section);
const busy = ref(false);
const message = ref("");
const output = ref("");
const dataVersion = ref("");
const titles = {
  progress: ["收集进度", ""],
  materials: ["制作材料清单", "自动汇总 DIY 家具所需基础材料与总数量"],
  backup: ["手账备份", ""],
} as const;
const heading = computed(() => titles[section.value]);
const furniture = ref(new Map<string, CatalogItem>());
const plans = computed(() => Object.entries(state.craftBag).map(([id, qty]) => {
  const item = furniture.value.get(id);
  return { id, qty, name: item?.name ?? `物品 #${id}`, icon: item?.icon, href: catalogSearchHref('/furniture/', item?.name ?? id) };
}));
const materials = computed(() => {
  const totals = new Map<number, { id: number; name: string; qty: number; icon?: string | null }>();
  for (const [id, quantity] of Object.entries(state.craftBag)) {
    for (const { id: materialId, name, qty, icon } of furniture.value.get(id)?.mats ?? []) {
      totals.set(materialId, { id: materialId, name, icon, qty: (totals.get(materialId)?.qty ?? 0) + qty * quantity });
    }
  }
  return [...totals.values()];
});
const profile = ref(readJournalProfile());
const profileInvalid = computed(() => !validJournalProfile(profile.value));
const uidValid = computed(() => /^\d{1,20}$/.test(profile.value.uid));
const syncUid = ref("");
const importProfile = ref(false);
const importCraftBag = ref(false);
const importResult = computed(() => pending.value && prepareJournalImport(pending.value, mode.value, {
  includeProfile: importProfile.value, includeCraftBag: importCraftBag.value,
}));
const scopeText = computed(() => {
  const backup = pending.value;
  if (!backup) return "";
  return (backup.scope ?? Object.keys(backup.collected)).map(key => (labels[key] ?? key) + (backup.mergeOnly?.includes(key) ? '（仅合并）' : '')).join("、") || "无";
});
let boundUid = profile.value.uid;
watch(profile, (value, previous) => {
  if (value !== previous) boundUid = value.uid;
  if (boundUid && boundUid !== value.uid) {
    boundUid = "";
    profile.value = { nick: "", starCode: "", uid: value.uid };
    return;
  }
  output.value = "";
  message.value = saveJournalProfile(value) ? "" : "本机无法保存用户信息";
}, { deep: true, flush: 'sync' });
function updateOptional(name: 'nick' | 'starCode', value: string) {
  boundUid = profile.value.uid;
  profile.value[name] = value;
}
function checkUid(uid: string) {
  if (profile.value.uid !== uid || readJournalProfile().uid !== uid) throw new Error("本机 UID 已变更，请重新打开备份面板核对");
}
const preview = computed(() => importResult.value && summarizeBackup(state, importResult.value));
const progress = computed(() => {
  const metrics = new Map(props.metrics.map(metric => [metric.key, metric]));
  return Object.entries(labels).map(([kind, label]) => {
    const metric = metrics.get(kind);
    return { label, count: metric ? `${collectionProgress(metric)} / ${metric.total}` : state.collected[kind]?.length ?? 0 };
  });
});

watch(() => section.value === "materials" && Object.keys(state.craftBag).length > 0, async needed => {
  if (needed) await loadVersionedData<CatalogItem[]>("furnitureIndex").then(items => {
    furniture.value = new Map(items.map(item => [String(item.id), item]));
  }, () => {});
}, { immediate: true });

async function run(action: () => void | Promise<void>) {
  busy.value = true;
  message.value = "";
  try {
    await action();
  } catch (error) {
    message.value = error instanceof Error ? error.message : "操作失败，请稍后重试";
  } finally {
    busy.value = false;
  }
}

function previewInput(value: string) {
  syncUid.value = "";
  pending.value = undefined;
  return run(async () => { pending.value = await resolveShareInput(value); });
}

watch(() => props.initialImport, value => {
  if (value === undefined) return;
  void previewInput(value);
}, { immediate: true });

function cancelImport() {
  pending.value = undefined;
  syncUid.value = "";
  message.value = "";
  emit("finishImport");
}

function confirmImport() {
  const result = importResult.value;
  if (!result) return;
  void run(() => {
    if (syncUid.value) checkUid(syncUid.value);
    restoreJournal(result);
    cancelImport();
    message.value = mode.value === "merge" ? "已合并手账备份" : "已恢复手账备份";
  });
}

function updateQuantity(id: string, quantity: number) {
  void run(() => setCraftBagQty(id, quantity));
}

function shareMaterials() {
  const text = materialsShareText(plans.value, materials.value);
  if (text) return run(() => copyShare(text));
}

function resetMaterials() {
  return run(async () => {
    // #ifdef H5
    if (window.confirm("清空所有制作计划？")) clearCraftBag();
    // #endif
    // #ifndef H5
    if ((await uni.showModal({ content: "清空所有制作计划？", confirmText: "清空" })).confirm) clearCraftBag();
    // #endif
  });
}

async function copy(value: string) {
  output.value = value;
  try {
  // #ifdef H5
    await navigator.clipboard.writeText(value);
  // #endif
  // #ifndef H5
    await uni.setClipboardData({ data: value });
  // #endif
    message.value = "备份已上传，链接已复制";
  } catch {
    message.value = "备份已上传，请手动复制上方链接";
  }
}

function uploadBackup() {
  if (busy.value) return;
  return run(async () => {
    output.value = "";
    const card = { ...profile.value };
    if (!validJournalProfile(card)) throw new Error("请核对 UID、昵称和星空码");
    boundUid = card.uid;
    const content = uploadNotice(card);
    // #ifdef H5
    if (!window.confirm(content)) return;
    // #endif
    // #ifndef H5
    if (!(await uni.showModal({ title: "确认上传备份？", content, confirmText: "上传" })).confirm) return;
    // #endif
    const version = await loadManifest().then(manifest => manifest.dataVersion, () => undefined);
    checkUid(card.uid);
    const uid = await uploadJournalBackup(journalSnapshot(version, { profile: card }));
    checkUid(uid);
    await copy(shortLink(uid));
  });
}

function syncBackup() {
  if (busy.value) return;
  const uid = profile.value.uid;
  if (!uidValid.value) { message.value = "UID 应为 1–20 位数字"; return; }
  boundUid = uid;
  mode.value = "merge";
  pending.value = undefined;
  return run(async () => {
    checkUid(uid);
    const backup = await resolveUidBackup(uid);
    checkUid(uid);
    syncUid.value = uid;
    pending.value = backup;
  });
}
watch(pending, backup => {
  importProfile.value = importCraftBag.value = false;
  if (backup) void loadManifest().then(manifest => { dataVersion.value = manifest.dataVersion; }, () => {});
});

const panel = computed(() => pending.value ? "backup-confirm" : section.value);
const title = computed(() => pending.value ? "确认导入手账" : heading.value[0]);
const showDetails = ref(false);
const comparisonRows = computed(() => {
  const data = preview.value;
  if (!data) return [];
  return showDetails.value ? [...data.totals, ...data.collections, ...data.stars] : data.totals;
});
watch(pending, () => { showDetails.value = false; });
function closePanel() {
  if (pending.value) cancelImport();
  else emit("close");
}
</script>

<template>
  <WikiDialog :key="panel" :panel="panel" :title="title" :busy="busy" @close="closePanel">
    <view class="journal-panel journal-dialog">
      <view class="journal-panel-header">
        <view class="journal-panel-title-wrap">
          <view class="journal-panel-title-row">
            <WikiImage alt="" class="official-star-bullet" :src="asset('official/star-brown.png')" mode="aspectFit" />
            <text class="journal-title" role="heading" aria-level="2">{{ title }}</text>
          </view>
          <view v-if="preview" class="journal-panel-hint">{{ mode === 'merge' ? '合并图鉴标记，同一条目取较高星级。' : '仅覆盖备份范围内的标记与星级，其余图鉴不变。' }}已有焕彩会保留。</view>
          <view v-else-if="heading[1]" class="journal-panel-hint">{{ heading[1] }}</view>
        </view>
        <WikiButton class="icon-btn" type="button" data-close title="关闭" aria-label="关闭" :disabled="busy" @click="closePanel">✕</WikiButton>
      </view>
      <scroll-view :key="panel" scroll-y class="journal-scroll" :data-panel-content="panel">
        <view class="journal-content">
          <template v-if="preview">
            <view v-if="pending?.profile" class="journal-panel-hint">备份来源　{{ profileText(pending.profile) }}。保留本机用户信息和制作清单。</view>
            <view class="journal-panel-hint backup-compare-version">项目数据版本　{{ dataVersion || '未知' }} → {{ pending?.dataVersion || '旧备份未记录' }}</view>
            <view class="journal-panel-hint">受影响的图鉴范围　{{ scopeText }}</view>
            <view class="search-group-title">升星 {{ preview.changes.up }} 次 · 降星 {{ preview.changes.down }} 次 · 焕彩 {{ preview.changes.radiantBefore }} → {{ preview.changes.radiantAfter }}</view>
            <view class="backup-compare-table" role="table" aria-label="手账导入前后对比">
              <view role="row" class="backup-compare-row backup-compare-head">
                <text v-for="label in ['项目', '当前手账', '导入后', '变化']" :key="label" role="columnheader">{{ label }}</text>
              </view>
              <view v-for="row in comparisonRows" :key="row.label" role="row" class="backup-compare-row">
                <text role="rowheader" class="journal-bold">{{ row.label }}</text>
                <text role="cell">{{ row.current.toLocaleString('zh-CN') }}</text>
                <text role="cell">{{ row.incoming.toLocaleString('zh-CN') }}</text>
                <view role="cell">
                  <view v-if="row.added" class="backup-compare-added">新增 {{ row.added }}</view>
                  <view v-if="row.removed" class="backup-compare-removed">移除 {{ row.removed }}</view>
                  <text v-if="!row.added && !row.removed">无变化</text>
                </view>
              </view>
            </view>
            <WikiButton type="button" class="journal-disclosure" :aria-expanded="showDetails" @click="showDetails = !showDetails">{{ showDetails ? '▾ 收起明细' : '▸ 查看各图鉴的标记与星级变化' }}</WikiButton>
            <view v-if="!syncUid" class="journal-controls" role="group" aria-label="导入方式">
              <WikiButton type="button" class="btn btn-secondary btn-sm" :class="{ 'journal-selected': mode === 'merge' }" :aria-pressed="mode === 'merge'" @click="mode = 'merge'">合并导入</WikiButton>
              <WikiButton type="button" class="btn btn-secondary btn-sm" :class="{ 'journal-selected': mode === 'replace' }" :aria-pressed="mode === 'replace'" @click="mode = 'replace'">覆盖导入</WikiButton>
            </view>
            <view v-if="message" class="backup-compare-removed" role="alert">{{ message }}</view>
            <view class="journal-controls backup-compare-actions">
              <WikiButton type="button" class="btn btn-secondary btn-sm" autofocus :disabled="busy" @click="cancelImport">取消</WikiButton>
              <WikiButton type="button" class="btn btn-primary btn-sm" :disabled="busy" @click="confirmImport">{{ mode === 'merge' ? '确认合并' : '确认导入' }}</WikiButton>
            </view>
          </template>
          <template v-else-if="section === 'progress'">
            <view v-for="item in progress" :key="item.label" class="journal-row">
              <text>{{ item.label }}</text><text>{{ item.count }}</text>
            </view>
          </template>
          <template v-else-if="section === 'materials'">
            <view v-if="!plans.length" class="search-empty-hint">制作材料清单还是空的，可在「全部家具」DIY 卡片中点击「+ 材料清单」加入。</view>
            <template v-else>
              <view class="search-group-title">已选制作计划</view>
              <view v-for="plan in plans" :key="plan.id" class="journal-row">
                <view class="journal-item">
                  <WikiLink :href="plan.href" @follow="emit('close')">
                    <view class="journal-row-link">
                      <WikiImage loading="lazy" alt="" v-if="plan.icon" class="journal-icon" :src="asset(plan.icon)" mode="aspectFit" />
                      <text>{{ plan.name }} ×{{ plan.qty }}</text>
                    </view>
                  </WikiLink>
                </view>
                <view class="journal-controls">
                  <WikiButton type="button" class="btn btn-secondary btn-sm" :title="'减少 ' + plan.name" :aria-label="'减少 ' + plan.name" @click="updateQuantity(plan.id, plan.qty - 1)">−</WikiButton>
                  <WikiButton type="button" class="btn btn-secondary btn-sm" :title="'增加 ' + plan.name" :aria-label="'增加 ' + plan.name" @click="updateQuantity(plan.id, plan.qty + 1)">+</WikiButton>
                  <WikiButton type="button" class="btn btn-ghost btn-sm" @click="updateQuantity(plan.id, 0)">移除</WikiButton>
                </view>
              </view>
              <template v-if="materials.length">
                <view class="search-group-title">所需基础材料汇总</view>
                <view class="mat-list journal-material-totals">
                  <view v-for="material in materials" :key="material.id" class="mat-pill">
                    <WikiImage loading="lazy" alt="" v-if="material.icon" :src="asset(material.icon)" class="pill-icon" mode="aspectFit" />
                    {{ material.name }} <text class="journal-bold">×{{ material.qty }}</text>
                  </view>
                </view>
              </template>
              <view class="journal-controls">
                <WikiButton type="button" class="btn btn-primary btn-sm" :disabled="busy || !materials.length" @click="shareMaterials">分享材料清单</WikiButton>
                <WikiButton type="button" class="btn btn-ghost btn-sm" :disabled="busy" @click="resetMaterials">清空材料清单</WikiButton>
              </view>
            </template>
          </template>
          <template v-else>
            <view v-if="busy" class="journal-panel-hint">{{ profileText(profile) }}</view>
            <view v-else class="market-profile backup-profile">
              <label class="market-field"><text class="market-field-label">昵称</text><MarketInput :model-value="profile.nick" @update:modelValue="updateOptional('nick', $event)" aria-label="昵称" placeholder="选填" :maxlength="16" /></label>
              <label class="market-field"><text class="market-field-label">星空码</text><MarketInput :model-value="profile.starCode" @update:modelValue="updateOptional('starCode', $event)" aria-label="星空码" placeholder="选填" :maxlength="32" :spellcheck="false" /></label>
              <label class="market-field"><text class="market-field-label">UID</text><MarketInput v-model="profile.uid" aria-label="UID" placeholder="必填，1–20 位数字" :maxlength="20" numeric /></label>
            </view>
            <view v-if="profile.uid && profileInvalid" class="journal-panel-hint">{{ uidValid ? '昵称最多 16 字，星空码限 32 位字母、数字、下划线或短横线。' : '请填写 1–20 位数字 UID，保留开头的零。' }}</view>
            <view class="backup-actions">
              <WikiButton type="button" class="btn-storybook btn-storybook-yellow" :disabled="busy || profileInvalid" @click="uploadBackup">上传备份</WikiButton>
              <WikiButton type="button" class="btn-storybook" :disabled="busy || !uidValid" @click="syncBackup">同步备份</WikiButton>
            </view>
            <text v-if="output" class="journal-output" selectable>{{ output }}</text>
          </template>
          <view v-if="busy || (!preview && message)" class="journal-panel-hint" role="status">{{ busy ? '处理中…' : message }}</view>
        </view>
      </scroll-view>
    </view>
  </WikiDialog>
</template>
