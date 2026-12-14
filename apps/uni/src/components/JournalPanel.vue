<script lang="ts">
import BackupInput from "./BackupInput.vue";
import MarketInput from "./MarketInput.vue";
import WikiButton from "./WikiButton.vue";
import WikiDialog from "./WikiDialog.vue";
import WikiImage from "./WikiImage.vue";
import WikiLink from "./WikiLink.vue";

export default { components: { BackupInput, MarketInput, WikiButton, WikiDialog, WikiImage, WikiLink } };
</script>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { CODE_PATTERN, JOURNAL_VERSION, SHARE_CODE_LENGTH, importLink, labels, MAX_BACKUP_BYTES, parseBackup, validJournalProfile, type JournalBackup } from "../../../../src/lib/journal-backup.ts";
import { catalogSearchHref } from "../../../../src/lib/catalog-search.ts";
import { materialsShareText } from "../../../../src/lib/wiki-share-text";
import { copyShare } from "../shared/copy-share";
import { asset } from "../shared/assets";
import { loadManifest, loadVersionedData } from "../shared/data";
import { collectionProgress, type CollectionMetric } from "../shared/home";
import {
  clearCraftBag, createShareCode, journalSnapshot, prepareJournalImport, resolveShareInput, restoreJournal, setCraftBagQty, state, summarizeBackup,
} from "../shared/journal";
import { readMarketProfile } from "../shared/market-profile";
import { encodeBackup } from "../shared/journal-backup-codec";
import type { CatalogItem } from "../shared/catalog";

type JournalSection = "progress" | "materials" | "backup";
const props = defineProps<{ metrics: CollectionMetric[]; initialImport?: string; section: JournalSection }>();
const emit = defineEmits<{ close: []; finishImport: [] }>();
const pending = ref<JournalBackup>();
const mode = ref<"merge" | "replace">("merge");
const section = computed(() => props.section);
const busy = ref(false);
const message = ref("");
const shareCode = ref("");
const output = ref("");
const dataVersion = ref("");
const titles = {
  progress: ["收集进度", ""],
  materials: ["制作材料清单", "自动汇总 DIY 家具所需基础材料与总数量"],
  backup: ["手账备份", "在设备之间同步图鉴标记和星级"],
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
const exportProfile = ref(false);
const exportCraftBag = ref(false);
const profile = ref({ nick: "", starCode: "", uid: "" });
const profileInvalid = computed(() => exportProfile.value && !validJournalProfile(profile.value));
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
function bagSummary(bag: Record<string, number>) {
  const quantities = Object.values(bag);
  return `${quantities.length} 种，共 ${quantities.reduce((sum, qty) => sum + qty, 0)} 件`;
}
function profileText(card: NonNullable<JournalBackup["profile"]>) {
  return `昵称 ${card.nick} · 星空码 ${card.starCode} · UID ${card.uid}`;
}
function toggleExportProfile() {
  if (!exportProfile.value) profile.value = readMarketProfile();
  exportProfile.value = !exportProfile.value;
}
watch([exportProfile, exportCraftBag, profile], () => {
  shareCode.value = output.value = message.value = "";
}, { deep: true });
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
  pending.value = undefined;
  return run(async () => { pending.value = await resolveShareInput(value); });
}

watch(() => props.initialImport, value => {
  if (value === undefined) return;
  void previewInput(value);
}, { immediate: true });

function cancelImport() {
  pending.value = undefined;
  message.value = "";
  emit("finishImport");
}

function confirmImport() {
  const result = importResult.value;
  if (!result) return;
  void run(() => {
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

async function snapshot() {
  const options = {
    profile: exportProfile.value ? { ...profile.value } : undefined,
    includeCraftBag: exportCraftBag.value,
  };
  const dataVersion = await loadManifest().then(manifest => manifest.dataVersion, () => undefined);
  return journalSnapshot(dataVersion, options);
}

async function copy(value: string | Promise<string>) {
  // #ifdef H5
  const clipboard = navigator.clipboard;
  const request = !clipboard ? undefined
    : typeof value !== "string" && typeof ClipboardItem === "function" && clipboard.write
      ? clipboard.write([new ClipboardItem({ "text/plain": value.then(text => new Blob([text], { type: "text/plain" })) })])
      : Promise.resolve(value).then(text => clipboard.writeText(text));
  const copied = request?.then(() => true, () => false);
  output.value = await value;
  message.value = await copied ? "已复制到剪贴板" : "请选中下方内容手动复制";
  // #endif
  // #ifndef H5
  output.value = await value;
  await uni.setClipboardData({ data: output.value }).then(() => {
    message.value = "已复制到剪贴板";
  }, () => { message.value = "自动复制失败，请长按下方内容手动复制"; });
  // #endif
}

function exportJson() {
  shareCode.value = output.value = "";
  return run(async () => {
    const json = JSON.stringify(await snapshot(), null, 2);
    // #ifdef H5
    const href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = href;
    link.download = `planet-wiki-v${JOURNAL_VERSION}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
    // #endif
    // #ifndef H5
    await copy(json);
    // #endif
  });
}

function exportLink() {
  shareCode.value = output.value = "";
  return run(() => copy(snapshot().then(async backup => importLink(await encodeBackup(backup), !!backup.profile))));
}

function exportCode() {
  return run(async () => {
    if (exportProfile.value) {
      const content = `将上传含市场名片的备份，拿到分享码的人都能看到以下信息。\n${profileText(profile.value)}`;
      // #ifdef H5
      if (!window.confirm(content)) return;
      // #endif
      // #ifdef MP-WEIXIN
      if (!(await uni.showModal({ title: "确认上传名片？", content, confirmText: "上传" })).confirm) return;
      // #endif
    }
    shareCode.value = output.value = "";
    await copy(snapshot().then(createShareCode).then(code => { shareCode.value = code; return code; }));
  });
}

const code = ref("");
const codeReady = computed(() => code.value.length >= SHARE_CODE_LENGTH && CODE_PATTERN.test(code.value));
watch(pending, backup => {
  importProfile.value = importCraftBag.value = false;
  if (backup) exportProfile.value = exportCraftBag.value = false;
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
function previewCode(nextMode: typeof mode.value) {
  if (!codeReady.value || busy.value) return;
  mode.value = nextMode;
  return previewInput(code.value);
}

const exportLabel = computed(() => {
  // #ifdef H5
  return "下载备份";
  // #endif
  // #ifndef H5
  return "导出 JSON";
  // #endif
});
function openFile(nextMode: typeof mode.value) {
  // #ifdef H5
  mode.value = nextMode;
  backupInput.value?.openFile(readFile);
  // #endif
  // #ifdef MP-WEIXIN
  return chooseBackupFile(nextMode);
  // #endif
}

// #ifdef H5
const backupInput = ref<InstanceType<typeof BackupInput>>();
function readFile(event: Event) {
  const field = event.target as HTMLInputElement;
  const file = field.files?.[0];
  field.value = "";
  if (!file) return;
  pending.value = undefined;
  void run(async () => {
    if (file.size > MAX_BACKUP_BYTES) throw new Error("JSON 备份超过 16 MiB");
    pending.value = parseBackup(await file.text());
  });
}
// #endif

// #ifdef MP-WEIXIN
function chooseBackupFile(nextMode: typeof mode.value) {
  mode.value = nextMode;
  return run(async () => {
    const { tempFiles: [file] } = await uni.chooseMessageFile({ count: 1, type: "file", extension: ["json"] });
    if (file.size > MAX_BACKUP_BYTES) throw new Error("JSON 备份超过 16 MiB");
    const raw = uni.getFileSystemManager().readFileSync(file.path, "utf8");
    pending.value = parseBackup(String(raw));
  });
}
// #endif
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
            <view class="journal-controls" role="group" aria-label="导入方式">
              <WikiButton type="button" class="btn btn-secondary btn-sm" :class="{ 'journal-selected': mode === 'merge' }" :aria-pressed="mode === 'merge'" @click="mode = 'merge'">合并导入</WikiButton>
              <WikiButton type="button" class="btn btn-secondary btn-sm" :class="{ 'journal-selected': mode === 'replace' }" :aria-pressed="mode === 'replace'" @click="mode = 'replace'">覆盖导入</WikiButton>
            </view>
            <template v-if="pending?.profile">
              <view class="search-group-title">备份中的市场名片</view>
              <view class="journal-panel-hint" selectable>{{ profileText(pending.profile) }}</view>
              <WikiButton type="button" class="journal-disclosure" :aria-pressed="importProfile" :disabled="busy" @click="importProfile = !importProfile">{{ importProfile ? '☑' : '☐' }} 采用备份名片，整组替换本机昵称、星空码和 UID</WikiButton>
            </template>
            <view v-else class="journal-panel-hint">备份未包含市场名片，保留本机名片。</view>
            <template v-if="pending?.craftBag">
              <view class="search-group-title">备份中的制作清单 · {{ bagSummary(pending.craftBag) }}</view>
              <WikiButton type="button" class="journal-disclosure" :aria-pressed="importCraftBag" :disabled="busy" @click="importCraftBag = !importCraftBag">{{ importCraftBag ? '☑' : '☐' }} 恢复制作清单（{{ mode === 'merge' ? '同一物品取较大数量' : '整份替换本机清单' }}）</WikiButton>
              <view class="journal-panel-hint">本机 {{ bagSummary(state.craftBag) }} → 导入后 {{ bagSummary(importResult?.craftBag ?? state.craftBag) }}</view>
            </template>
            <view v-else class="journal-panel-hint">备份未包含制作清单，保留本机清单。</view>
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
            <view class="journal-panel-hint">v6 备份包含图鉴标记、星级和焕彩。导入时会保留本机已有的焕彩。</view>
            <WikiButton type="button" class="journal-disclosure" :aria-pressed="exportProfile" :disabled="busy" @click="toggleExportProfile">{{ exportProfile ? '☑' : '☐' }} 包含市场名片（昵称、星空码、UID）</WikiButton>
            <template v-if="exportProfile">
              <view class="market-hint">拿到备份、链接或分享码的人都能看到名片。生成分享码会将备份上传到服务器。</view>
              <view class="journal-panel-hint">请核对并填齐三项。这里的修改仅用于导出。</view>
              <view v-if="busy" class="journal-panel-hint">{{ profileText(profile) }}</view>
              <view v-else class="market-profile">
                <label class="market-field"><text class="market-field-label">昵称</text><MarketInput v-model="profile.nick" aria-label="昵称" placeholder="1–16 个字符" /></label>
                <label class="market-field"><text class="market-field-label">星空码</text><MarketInput v-model="profile.starCode" aria-label="星空码" placeholder="字母、数字、- 或 _" :maxlength="32" /></label>
                <label class="market-field"><text class="market-field-label">UID</text><MarketInput v-model="profile.uid" aria-label="UID" placeholder="1–20 位数字" :maxlength="20" numeric /></label>
              </view>
              <view v-if="profileInvalid" class="market-hint">昵称 1–16 字，星空码 1–32 位（字母、数字、- 或 _），UID 1–20 位数字。</view>
            </template>
            <WikiButton type="button" class="journal-disclosure" :aria-pressed="exportCraftBag" :disabled="busy" @click="exportCraftBag = !exportCraftBag">{{ exportCraftBag ? '☑' : '☐' }} 包含制作清单（{{ bagSummary(state.craftBag) }}）</WikiButton>
            <view class="journal-controls backup-export-controls">
              <WikiButton type="button" class="btn btn-secondary btn-sm" :disabled="busy || profileInvalid" @click="exportJson">{{ exportLabel }}</WikiButton>
              <WikiButton type="button" class="btn btn-secondary btn-sm" :disabled="busy || profileInvalid" @click="exportLink">生成导入链接</WikiButton>
              <WikiButton type="button" class="btn btn-primary btn-sm" :disabled="busy || profileInvalid" @click="exportCode">生成分享码</WikiButton>
            </view>
            <BackupInput ref="backupInput" v-model="code" :disabled="busy" @paste-backup="previewInput" @confirm="previewCode('replace')" />
            <view class="journal-controls backup-import-controls">
              <WikiButton type="button" class="btn btn-secondary btn-sm" :disabled="busy" @click="openFile('merge')">合并备份</WikiButton>
              <WikiButton type="button" class="btn btn-secondary btn-sm" :disabled="busy" @click="openFile('replace')">导入备份</WikiButton>
              <WikiButton type="button" class="btn btn-secondary btn-sm" :disabled="busy || !codeReady" @click="previewCode('merge')">合并分享码</WikiButton>
              <WikiButton type="button" class="btn btn-primary btn-sm" :disabled="busy || !codeReady" @click="previewCode('replace')">导入分享码</WikiButton>
            </view>
            <text v-if="shareCode" class="journal-output" selectable>分享码 {{ shareCode }}</text>
            <text v-if="output && output !== shareCode" class="journal-output" selectable>{{ output }}</text>
          </template>
          <view v-if="busy || (!preview && message)" class="journal-panel-hint" role="status">{{ busy ? '处理中…' : message }}</view>
        </view>
      </scroll-view>
    </view>
  </WikiDialog>
</template>
