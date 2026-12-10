<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { importLink, labels, mergeJournalBackup, MAX_BACKUP_BYTES, parseBackup, type JournalBackup } from "../../../../src/lib/journal-backup.ts";
import { asset } from "../shared/assets";
import { loadManifest, loadVersionedData } from "../shared/data";
import { collectionProgress, type CollectionMetric } from "../shared/home";
import {
  createShareCode, journalSnapshot, resolveShareInput, restoreJournal, setCraftBagQty, state, summarizeBackup, toggleWishlist,
} from "../shared/journal";
import { encodeBackup } from "../shared/journal-backup-codec";
import type { CatalogItem } from "../shared/catalog";
import WikiLink from "./WikiLink.vue";

const props = defineProps<{ metrics: CollectionMetric[]; initialImport?: string; section: "progress" | "lists" | "backup" }>();
const emit = defineEmits<{ close: []; finishImport: [] }>();
const input = ref("");
const pending = ref<JournalBackup>();
const mode = ref<"merge" | "replace">("merge");
const section = ref<"progress" | "lists" | "backup">(props.section);
const busy = ref(false);
const message = ref("");
const shareCode = ref("");
const output = ref("");
const furniture = ref(new Map<string, string>());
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

watch(() => section.value === "lists" && Object.keys(state.craftBag).length > 0, async needed => {
  if (needed) await loadVersionedData<CatalogItem[]>("furnitureIndex").then(items => {
    furniture.value = new Map(items.map(item => [String(item.id), item.name]));
  }, () => {});
});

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
  section.value = "backup";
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
    cancelImport();
    message.value = "已恢复手账备份";
  });
}

function updateQuantity(id: string, quantity: number) {
  void run(() => setCraftBagQty(id, quantity));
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
    link.download = "星布谷手账.json";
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
  <view class="wiki-modal-backdrop" @click.self="emit('close')">
    <view class="modal wiki-modal journal-panel journal-dialog" role="dialog" aria-modal="true" aria-label="我的手账">
      <view class="journal-panel-header">
        <view class="journal-panel-title-row">
          <image class="official-star-bullet" :src="asset('official/star-brown.png')" mode="aspectFit" />
          <text class="wiki-heading">我的手账</text>
        </view>
        <button class="icon-btn" aria-label="关闭" @click="emit('close')">✕</button>
      </view>
      <scroll-view scroll-y class="journal-scroll">
        <view class="wiki-stack journal-content">
          <view class="wiki-row filter-bar" v-if="!pending">
            <button class="wiki-button" :class="{ 'wiki-button-active': section === 'progress' }" @click="section = 'progress'">收集进度</button>
            <button class="wiki-button" :class="{ 'wiki-button-active': section === 'lists' }" @click="section = 'lists'">心愿与制作</button>
            <button class="wiki-button" :class="{ 'wiki-button-active': section === 'backup' }" @click="section = 'backup'">导入与导出</button>
          </view>
          <template v-if="section === 'progress'">
            <view v-for="item in progress" :key="item.label" class="wiki-list-row">
              <text class="wiki-grow">{{ item.label }}</text><text>{{ item.count }}</text>
            </view>
          </template>
          <template v-else-if="section === 'lists'">
            <text class="wiki-heading">心愿单</text>
            <text v-if="!state.wishlist.length" class="wiki-muted">暂无心愿</text>
            <view v-for="wish in state.wishlist" :key="wish.kind + '/' + wish.id" class="wiki-list-row">
              <WikiLink :href="wish.href" class="wiki-link wiki-grow" @follow="emit('close')">{{ wish.name }}</WikiLink>
              <button class="wiki-button" @click="run(() => { toggleWishlist(wish); })">移除</button>
            </view>
            <text class="wiki-heading">制作清单</text>
            <text v-if="!Object.keys(state.craftBag).length" class="wiki-muted">可从家具图鉴添加制作项目</text>
            <view v-for="(quantity, id) in state.craftBag" :key="id" class="wiki-list-row">
              <text class="wiki-grow">{{ furniture.get(id) ?? ('物品 #' + id) }}</text>
              <button class="wiki-button" :aria-label="'减少 ' + (furniture.get(id) ?? id)" @click="updateQuantity(id, quantity - 1)">−</button>
              <text>{{ quantity }}</text>
              <button class="wiki-button" :aria-label="'增加 ' + (furniture.get(id) ?? id)" @click="updateQuantity(id, quantity + 1)">+</button>
            </view>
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
              <!-- #ifdef H5 -->
              <label class="wiki-button">选择 JSON 文件
                <input class="journal-file" type="file" accept=".json,application/json" :disabled="busy" @change="readFile" />
              </label>
              <!-- #endif -->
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
</template>

<style scoped>
.journal-dialog { max-width: 34rem; }
.journal-scroll { height: min(62vh, 34rem); margin-top: 14px; }
.journal-content { min-height: 0; }
.journal-output { display: block; overflow-wrap: anywhere; white-space: pre-wrap; }
</style>
