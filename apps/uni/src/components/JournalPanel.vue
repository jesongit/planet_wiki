<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { CODE_PATTERN, JOURNAL_VERSION, SHARE_CODE_LENGTH, importLink, labels, mergeJournalBackup, MAX_BACKUP_BYTES, parseBackup, type JournalBackup } from "../../../../src/lib/journal-backup.ts";
import { catalogSearchHref } from "../../../../src/lib/catalog-search.ts";
import { materialsShareText } from "../../../../src/lib/wiki-share-text";
import { copyShare } from "../shared/copy-share";
import { asset } from "../shared/assets";
import { loadManifest, loadVersionedData } from "../shared/data";
import { collectionProgress, type CollectionMetric } from "../shared/home";
import {
  clearCraftBag, createShareCode, journalSnapshot, resolveShareInput, restoreJournal, setCraftBagQty, state, summarizeBackup,
} from "../shared/journal";
import { encodeBackup } from "../shared/journal-backup-codec";
import type { CatalogItem } from "../shared/catalog";
import WikiLink from "./WikiLink.vue";
// #ifdef H5
import { NativeButton, NativeInput } from "./NativeControls";
// #endif

type JournalSection = "progress" | "materials" | "backup";
const props = defineProps<{ metrics: CollectionMetric[]; initialImport?: string; section: JournalSection }>();
const emit = defineEmits<{ close: []; finishImport: [] }>();
const input = ref("");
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
  backup: ["手账备份", "在浏览器之间同步图鉴标记和星级"],
} as const;
const heading = computed(() => titles[section.value]);
const furniture = ref(new Map<string, CatalogItem>());
const materials = computed(() => {
  const totals = new Map<number, { id: number; name: string; qty: number; icon?: string | null }>();
  for (const [id, quantity] of Object.entries(state.craftBag)) {
    for (const { id: materialId, name, qty, icon } of furniture.value.get(id)?.mats ?? []) {
      totals.set(materialId, { id: materialId, name, icon, qty: (totals.get(materialId)?.qty ?? 0) + qty * quantity });
    }
  }
  return [...totals.values()];
});
const importResult = computed(() => pending.value && (mode.value === "merge"
  ? mergeJournalBackup(state, pending.value) : pending.value));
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
  input.value = value;
  void previewInput(value);
}, { immediate: true });

function cancelImport() {
  pending.value = undefined;
  input.value = "";
  message.value = "";
  emit("finishImport");
}

function confirmImport() {
  const result = importResult.value;
  if (!result) return;
  void run(() => {
    restoreJournal(result);
    // #ifdef H5
    confirmDialog.value?.close("imported");
    // #endif
    // #ifndef H5
    cancelImport();
    message.value = mode.value === "merge" ? "已合并手账备份" : "已恢复手账备份";
    // #endif
  });
}

function updateQuantity(id: string, quantity: number) {
  void run(() => setCraftBagQty(id, quantity));
}

function shareMaterials() {
  const items = Object.entries(state.craftBag).map(([id, qty]) => ({ name: furniture.value.get(id)?.name ?? `物品 #${id}`, qty }));
  const text = materialsShareText(items, materials.value);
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
  const dataVersion = await loadManifest().then(manifest => manifest.dataVersion, () => undefined);
  return journalSnapshot(dataVersion);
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
  return run(() => copy(snapshot().then(encodeBackup).then(importLink)));
}

function exportCode() {
  return run(() => copy(snapshot().then(createShareCode).then(code => { shareCode.value = code; return code; })));
}

// #ifdef H5
const dialog = ref<HTMLDialogElement>();
const confirmDialog = ref<HTMLDialogElement>();
const fileInput = ref<InstanceType<typeof NativeInput>>();
const code = ref("");
const cursor = ref(0);
const codeReady = computed(() => code.value.length >= SHARE_CODE_LENGTH && CODE_PATTERN.test(code.value));
const changedCollections = computed(() => preview.value?.collections.filter(row => row.current || row.incoming) ?? []);
const comparisons = computed(() => [
  { label: "手账导入前后对比", rows: preview.value?.totals ?? [] },
  { label: "各图鉴的标记变化", rows: changedCollections.value },
]);

watch(dialog, node => { if (node && !node.open) node.showModal(); }, { flush: "post" });
watch(confirmDialog, node => { if (node && !node.open) node.showModal(); }, { flush: "post" });
watch(pending, backup => {
  if (backup) void loadManifest().then(manifest => { dataVersion.value = manifest.dataVersion; }, () => {});
});

function readCode(event: Event) {
  const field = event.target as HTMLInputElement;
  const clean = field.value.replace(/[^A-Za-z0-9_-]/g, "").slice(0, SHARE_CODE_LENGTH);
  if (field.value !== clean) field.value = clean;
  code.value = clean;
  selectCode(event);
}

function closeConfirmation() {
  const imported = confirmDialog.value?.returnValue === "imported";
  cancelImport();
  if (imported) message.value = mode.value === "merge" ? "已合并手账备份" : "已恢复手账备份";
}

function selectCode(event: Event) {
  const field = event.target as HTMLInputElement;
  cursor.value = Math.min(field.selectionStart ?? code.value.length, SHARE_CODE_LENGTH - 1);
}

function pasteCode(event: ClipboardEvent) {
  const value = event.clipboardData?.getData("text/plain").trim();
  if (!value) return;
  event.preventDefault();
  if (CODE_PATTERN.test(value)) {
    code.value = value;
    (event.target as HTMLInputElement).value = value;
    cursor.value = SHARE_CODE_LENGTH - 1;
  } else {
    input.value = value;
    void previewInput(value);
  }
}

function openFile(nextMode: typeof mode.value) {
  mode.value = nextMode;
  fileInput.value?.$el.click();
}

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
function chooseBackupFile() {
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
  <!-- #ifdef H5 -->
  <dialog ref="dialog" :data-panel="section" :aria-labelledby="'panel-' + section"
    @close="emit('close')" @click.self="dialog?.close()">
    <div class="journal-panel">
      <header class="journal-panel-header">
        <div class="journal-panel-title-wrap">
          <div class="journal-panel-title-row">
            <img class="official-star-bullet" :src="asset('official/star-brown.png')" alt="" />
            <h2 :id="'panel-' + section">{{ heading[0] }}</h2>
          </div>
          <p v-if="heading[1]" class="journal-panel-hint">{{ heading[1] }}</p>
        </div>
        <NativeButton class="icon-btn" type="button" data-close aria-label="关闭" @click="dialog?.close()">✕</NativeButton>
      </header>
      <div :data-panel-content="section">
        <template v-if="section === 'materials'">
          <div v-if="!Object.keys(state.craftBag).length" class="search-empty-hint">制作材料清单还是空的，可在「全部家具」DIY 卡片中点击「+ 材料清单」加入。</div>
          <template v-else>
            <h3 class="search-group-title">已选制作计划</h3>
            <div v-for="(quantity, id) in state.craftBag" :key="id" class="journal-row">
              <WikiLink :href="catalogSearchHref('/furniture/', furniture.get(id)?.name ?? id)" class="journal-row-link" @follow="dialog?.close()">
                <img v-if="furniture.get(id)?.icon" class="journal-icon" :src="asset(furniture.get(id)?.icon)" alt="" loading="lazy" />
                {{ furniture.get(id)?.name ?? id }} ×{{ quantity }}
              </WikiLink>
              <div class="journal-controls">
                <NativeButton class="btn btn-secondary btn-sm" type="button" :aria-label="'减少 ' + (furniture.get(id)?.name ?? id)" @click="updateQuantity(id, quantity - 1)">−</NativeButton>
                <NativeButton class="btn btn-secondary btn-sm" type="button" :aria-label="'增加 ' + (furniture.get(id)?.name ?? id)" @click="updateQuantity(id, quantity + 1)">+</NativeButton>
                <NativeButton class="btn btn-ghost btn-sm" type="button" @click="updateQuantity(id, 0)">移除</NativeButton>
              </div>
            </div>
            <h3 class="search-group-title">所需基础材料汇总</h3>
            <div class="mat-list journal-material-totals">
              <span v-for="material in materials" :key="material.id" class="mat-pill">
                <img v-if="material.icon" :src="asset(material.icon)" class="pill-icon" alt="" loading="lazy" />
                {{ material.name }} <strong>×{{ material.qty }}</strong>
              </span>
            </div>
            <div class="journal-controls">
              <NativeButton class="btn btn-primary btn-sm" type="button" :disabled="busy || !materials.length" @click="shareMaterials">分享材料清单</NativeButton>
              <NativeButton class="btn btn-ghost btn-sm" type="button" :disabled="busy" @click="resetMaterials">清空材料清单</NativeButton>
            </div>
          </template>
        </template>
        <template v-else-if="section === 'backup'">
          <div class="journal-controls backup-export-controls">
            <NativeButton class="btn btn-secondary btn-sm" type="button" :disabled="busy" @click="exportJson">下载备份</NativeButton>
            <NativeButton class="btn btn-secondary btn-sm" type="button" :disabled="busy" @click="exportLink">生成导入链接</NativeButton>
            <NativeButton class="btn btn-primary btn-sm" type="button" :disabled="busy" @click="exportCode">生成分享码</NativeButton>
          </div>
          <form class="backup-code-form" @submit.prevent="mode = 'replace'; previewInput(code)">
            <div class="backup-code-field">
              <NativeInput :value="code" class="backup-code-input" type="text" autocomplete="one-time-code" autocapitalize="off" :spellcheck="false"
                aria-label="输入六位分享码或粘贴导入链接" title="输入六位分享码或粘贴导入链接"
                @input="readCode" @paste="pasteCode" @focus="selectCode" @select="selectCode"
                @keyup="selectCode" @click="selectCode" />
              <div class="backup-code-cells" aria-hidden="true" :data-long-code="code.length > SHARE_CODE_LENGTH ? '' : undefined">
                <span v-for="index in SHARE_CODE_LENGTH" :key="index" :data-active="cursor === index - 1 ? '' : undefined">
                  {{ index === SHARE_CODE_LENGTH ? code.slice(index - 1) : code[index - 1] }}
                </span>
              </div>
            </div>
            <div class="journal-controls">
              <NativeButton class="btn btn-secondary btn-sm" type="button" :disabled="busy" @click="openFile('merge')">合并备份</NativeButton>
              <NativeButton class="btn btn-secondary btn-sm" type="button" :disabled="busy" @click="openFile('replace')">导入备份</NativeButton>
              <NativeButton class="btn btn-secondary btn-sm" type="button" :disabled="busy || !codeReady" @click="mode = 'merge'; previewInput(code)">合并分享码</NativeButton>
              <NativeButton class="btn btn-primary btn-sm" type="submit" :disabled="busy || !codeReady">导入分享码</NativeButton>
            </div>
          </form>
          <NativeInput ref="fileInput" type="file" accept=".json,application/json" hidden @change="readFile" />
          <p v-if="output" class="journal-output">{{ output }}</p>
        </template>
        <p v-else v-for="item in progress" :key="item.label" class="journal-row">{{ item.label }} <span>{{ item.count }}</span></p>
        <p v-if="busy || message" class="journal-panel-hint" role="status">{{ busy ? '处理中…' : message }}</p>
      </div>
    </div>
  </dialog>
  <dialog v-if="pending" ref="confirmDialog" data-panel="backup-confirm" aria-labelledby="panel-backup-confirm"
    @close="closeConfirmation" @click.self="confirmDialog?.close()">
    <div class="journal-panel">
      <header class="journal-panel-header">
        <div class="journal-panel-title-wrap">
          <div class="journal-panel-title-row">
            <img class="official-star-bullet" :src="asset('official/star-brown.png')" alt="" />
            <h2 id="panel-backup-confirm">确认导入手账</h2>
          </div>
          <p class="journal-panel-hint">{{ mode === 'merge' ? '合并图鉴标记与星级，同一条目以备份为准。' : '导入会替换本设备的图鉴标记与星级。' }}材料清单留在本设备。</p>
        </div>
        <NativeButton class="icon-btn" type="button" data-close aria-label="关闭" @click="confirmDialog?.close()">✕</NativeButton>
      </header>
      <div data-panel-content="backup-confirm">
        <p class="journal-panel-hint backup-compare-version">项目数据版本　{{ dataVersion || '未知' }} → {{ pending.dataVersion || '旧备份未记录' }}</p>
        <template v-for="({ label, rows }, index) in comparisons" :key="label">
          <component :is="index === 0 ? 'div' : 'details'" v-if="rows.length" :class="index === 0 ? undefined : 'backup-compare-details'">
            <summary v-if="index > 0">查看各图鉴的标记变化</summary>
            <table class="backup-compare-table" :aria-label="label">
              <thead><tr><th v-for="title in ['项目', '当前手账', '导入后', '变化']" :key="title" scope="col">{{ title }}</th></tr></thead>
              <tbody><tr v-for="row in rows" :key="row.label">
                <th scope="row">{{ row.label }}</th><td>{{ row.current.toLocaleString('zh-CN') }}</td><td>{{ row.incoming.toLocaleString('zh-CN') }}</td>
                <td><span v-if="row.added" class="backup-compare-added">新增 {{ row.added }}</span>
                  <span v-if="row.removed" class="backup-compare-removed">移除 {{ row.removed }}</span>
                  <template v-if="!row.added && !row.removed">无变化</template>
                </td>
              </tr></tbody>
            </table>
          </component>
        </template>
        <div class="journal-controls" role="group" aria-label="导入方式">
          <NativeButton class="btn btn-secondary btn-sm" type="button" :aria-pressed="mode === 'merge'" @click="mode = 'merge'">合并导入</NativeButton>
          <NativeButton class="btn btn-secondary btn-sm" type="button" :aria-pressed="mode === 'replace'" @click="mode = 'replace'">覆盖导入</NativeButton>
        </div>
        <p v-if="message" class="backup-compare-removed" role="alert">{{ message }}</p>
        <div class="journal-controls backup-compare-actions">
          <NativeButton class="btn btn-secondary btn-sm" type="button" autofocus @click="confirmDialog?.close()">取消</NativeButton>
          <NativeButton class="btn btn-primary btn-sm" type="button" :disabled="busy" @click="confirmImport">{{ mode === 'merge' ? '确认合并' : '确认导入' }}</NativeButton>
        </div>
      </div>
    </div>
  </dialog>
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <view class="wiki-modal-backdrop" @click.self="emit('close')">
    <view class="modal wiki-modal journal-panel journal-dialog" role="dialog" aria-modal="true" :aria-label="heading[0]">
      <view class="journal-panel-header">
        <view class="journal-panel-title-row">
          <image class="official-star-bullet" :src="asset('official/star-brown.png')" mode="aspectFit" />
          <text class="wiki-heading">{{ heading[0] }}</text>
        </view>
        <button class="icon-btn" aria-label="关闭" @click="emit('close')">✕</button>
      </view>
      <scroll-view scroll-y class="journal-scroll">
        <view class="wiki-stack journal-content">
          <template v-if="section === 'progress'">
            <view v-for="item in progress" :key="item.label" class="wiki-list-row">
              <text class="wiki-grow">{{ item.label }}</text><text>{{ item.count }}</text>
            </view>
          </template>
          <template v-else-if="section === 'materials'">
            <text v-if="!Object.keys(state.craftBag).length" class="wiki-muted">可从家具图鉴添加制作项目</text>
            <template v-else>
              <text class="wiki-heading">已选制作计划</text>
              <view v-for="(quantity, id) in state.craftBag" :key="id" class="wiki-list-row">
                <WikiLink :href="'/furniture/?q=' + encodeURIComponent(furniture.get(id)?.name ?? id)" class="wiki-link wiki-grow" @follow="emit('close')">
                  {{ furniture.get(id)?.name ?? ('物品 #' + id) }} ×{{ quantity }}
                </WikiLink>
                <button class="wiki-button" :aria-label="'减少 ' + (furniture.get(id)?.name ?? id)" @click="updateQuantity(id, quantity - 1)">−</button>
                <button class="wiki-button" :aria-label="'增加 ' + (furniture.get(id)?.name ?? id)" @click="updateQuantity(id, quantity + 1)">+</button>
                <button class="wiki-button" @click="updateQuantity(id, 0)">移除</button>
              </view>
              <template v-if="materials.length">
                <text class="wiki-heading">所需基础材料汇总</text>
                <view class="mat-list">
                  <view v-for="material in materials" :key="material.id" class="mat-pill">
                    <image v-if="material.icon" :src="asset(material.icon)" class="pill-icon" mode="aspectFit" />
                    {{ material.name }} ×{{ material.qty }}
                  </view>
                </view>
              </template>
              <view class="wiki-row">
                <button class="wiki-button" :disabled="busy || !materials.length" @click="shareMaterials">分享材料清单</button>
                <button class="wiki-button" :disabled="busy" @click="resetMaterials">清空材料清单</button>
              </view>
            </template>
          </template>
          <template v-else-if="preview">
            <text class="wiki-heading">导入预览</text>
            <view class="wiki-row">
              <button class="wiki-button" :class="{ 'wiki-button-active': mode === 'merge' }" @click="mode = 'merge'">合并导入</button>
              <button class="wiki-button" :class="{ 'wiki-button-active': mode === 'replace' }" @click="mode = 'replace'">覆盖导入</button>
            </view>
            <view v-for="row in [...preview.collections, ...preview.stars]" :key="row.label" class="wiki-list-row">
              <text class="wiki-grow">{{ row.label }}</text>
              <text>{{ row.current }} → {{ row.incoming }}</text>
              <text class="wiki-muted" v-if="row.added || row.removed">+{{ row.added }} / −{{ row.removed }}</text>
            </view>
            <view class="wiki-row">
              <button class="wiki-button wiki-button-active" :disabled="busy" @click="confirmImport">确认导入</button>
              <button class="wiki-button" @click="cancelImport">取消</button>
            </view>
          </template>
          <template v-else>
            <text class="wiki-heading">导出手账</text>
            <view class="wiki-row">
              <button class="wiki-button" :disabled="busy" @click="exportJson">导出 JSON</button>
              <button class="wiki-button" :disabled="busy" @click="exportLink">复制导入链接</button>
              <button class="wiki-button" :disabled="busy" @click="exportCode">生成 6 位分享码</button>
            </view>
            <text v-if="shareCode" selectable>分享码 {{ shareCode }}</text>
            <text v-if="output && output !== shareCode" class="journal-output" selectable>{{ output }}</text>
            <text class="wiki-heading">导入手账</text>
            <textarea v-model="input" class="wiki-input journal-input" aria-label="手账备份" :maxlength="-1"
              placeholder="粘贴导入链接、分享码或 JSON 文本" :disabled="busy" />
            <view class="wiki-row">
              <button class="wiki-button wiki-button-active" :disabled="busy" @click="previewInput(input)">预览导入</button>
              <!-- #ifdef MP-WEIXIN -->
              <button class="wiki-button" :disabled="busy" @click="chooseBackupFile">选择 JSON 文件</button>
              <!-- #endif -->
            </view>
          </template>
          <text v-if="busy" class="wiki-muted" role="status">处理中…</text>
          <text v-if="message" class="wiki-muted" role="status">{{ message }}</text>
        </view>
      </scroll-view>
    </view>
  </view>
  <!-- #endif -->
</template>

<style scoped>
.journal-dialog { max-width: 34rem; }
.journal-scroll { height: min(62vh, 34rem); margin-top: 14px; }
.journal-content { min-height: 0; }
.journal-output { display: block; overflow-wrap: anywhere; white-space: pre-wrap; }
.journal-material-totals { margin: 8px 0 14px; }
[aria-pressed="true"].btn-secondary { background: var(--yellow-soft); }
</style>
