<script setup lang="ts">
import { computed, nextTick, onMounted, onScopeDispose, ref, shallowRef } from "vue";
import { asset } from "../shared/assets";
import { loadVersionedData } from "../shared/data";
import { searchKindLabels, searchWiki, type SearchEntry } from "../shared/search";
import SearchField from "./SearchField.vue";
import WikiLink from "./WikiLink.vue";
import WikiDialog from "./WikiDialog.vue";
import WikiButton from "./WikiButton.vue";
import WikiImage from "./WikiImage.vue";

const emit = defineEmits<{ close: [] }>();
const loading = ref(false);
const error = ref(false);
const entries = shallowRef<SearchEntry[]>();
const draft = ref("");
const keyword = ref("");
const limit = ref(12);
const groups = computed(() => {
  const grouped = new Map<string, SearchEntry[]>();
  for (const entry of searchWiki(entries.value ?? [], keyword.value, Infinity)) {
    const label = searchKindLabels[entry.kind] ?? entry.kind;
    const rows = grouped.get(label) ?? [];
    rows.push(entry);
    grouped.set(label, rows);
  }
  return [...grouped];
});

const hasMore = computed(() => groups.value.some(([, rows]) => rows.length > limit.value));
const resultsRoot = ref<HTMLElement>();
const mobile = ref(true);
// #ifdef H5
const width = window.matchMedia("(max-width: 760px)");
function syncWidth() { mobile.value = width.matches; }
syncWidth();
width.addEventListener("change", syncWidth);
onScopeDispose(() => width.removeEventListener("change", syncWidth));
// #endif

// 手机按整个列表截取，后续批次仅追加到末尾，避免在已读分组中间插入结果。
const mobileLimit = ref(12);
const resultGroups = computed(() => {
  let remaining = mobileLimit.value;
  const result = [];
  for (const [label, rows] of groups.value) {
    const visible = rows.slice(0, mobile.value ? remaining : limit.value);
    result.push({ label, total: rows.length, visible });
    remaining -= visible.length;
    if (mobile.value && remaining <= 0) break;
  }
  return result;
});
const total = computed(() => groups.value.reduce((sum, [, rows]) => sum + rows.length, 0));
let appending = false;
function appendResults() {
  if (!mobile.value || appending || mobileLimit.value >= total.value) return;
  appending = true;
  mobileLimit.value += 12;
  void nextTick(() => { appending = false; });
}
function moveFocus(event: KeyboardEvent) {
  // #ifdef H5
  if (event.isComposing || !["ArrowDown", "ArrowUp"].includes(event.key)) return;
  const links = [...(resultsRoot.value?.querySelectorAll<HTMLAnchorElement>("a.search-item") ?? [])];
  if (!links.length) return;
  if (!(event.target instanceof HTMLInputElement) && !links.includes(event.target as HTMLAnchorElement)) return;
  event.preventDefault();
  const index = links.indexOf(document.activeElement as HTMLAnchorElement);
  const next = event.key === "ArrowDown" ? (index + 1) % links.length : index <= 0 ? links.length - 1 : index - 1;
  links[next].focus();
  // #endif
}

async function show() {
  if (entries.value || loading.value) return;
  error.value = false;
  loading.value = true;
  try {
    entries.value = await loadVersionedData<SearchEntry[]>("searchIndex");
  } catch {
    error.value = true;
  } finally {
    loading.value = false;
  }
}

// 搜索面板按需挂载，输入期间即可复用索引请求。
onMounted(() => { void show(); });
function submitSearch(query: string) {
  keyword.value = query;
  limit.value = 12;
  mobileLimit.value = 12;
  if (query.trim()) void show();
}

function close() { emit("close"); }
</script>

<template>
  <WikiDialog panel="search" title="全站极速搜索" @close="close">
    <div class="journal-panel">
      <header class="journal-panel-header">
        <div class="journal-panel-title-wrap">
          <div class="journal-panel-title-row">
            <WikiImage class="official-star-bullet" :src="asset('official/star-brown.png')" alt="" />
            <h2 class="wiki-heading" id="panel-search">全站极速搜索</h2>
          </div>
          <p class="journal-panel-hint">动物、菜谱、家具、外观、友邻、兑换码与攻略问答</p>
        </div>
        <WikiButton class="icon-btn" aria-label="关闭" @click="close">✕</WikiButton>
      </header>
      <div data-panel-content="search" class="search-content" @keydown="moveFocus">
        <SearchField v-model="draft" class="panel-search-box" label="搜索关键词"
          placeholder="搜索名称、ID、拼音首字母或兑换码…" autofocus @submit="submitSearch" />
        <scroll-view :key="keyword" class="search-scroll" :class="{ 'search-scroll-mobile': mobile && total > 0 }"
          :scroll-y="mobile" :lower-threshold="100" @scrolltolower="appendResults">
        <div ref="resultsRoot" class="journal-results" :class="{ 'search-scroll-desktop': !mobile }">
          <div v-if="!keyword.trim()" class="search-empty-hint">输入关键词即可跨全站检索，例如：<strong class="search-key">三色锦鲤</strong>、<strong class="search-key">ssjl</strong>、<strong class="search-key">41001</strong>、<strong class="search-key">XBGD1204</strong></div>
          <template v-else-if="error">
            <div class="search-empty-hint">图鉴加载失败，请稍后重试</div>
            <WikiButton type="button" class="btn btn-primary btn-sm" @click="show">重试</WikiButton>
          </template>
          <div v-else-if="loading" class="search-empty-hint" role="status">正在加载全站搜索索引…</div>
          <div v-else-if="!groups.length" class="search-empty-hint" role="status">没有找到匹配条目，换个关键词试试吧</div>
          <template v-for="group in resultGroups" v-else :key="group.label">
            <h3 class="search-group-title">{{ group.label }} · {{ group.total }}</h3>
            <WikiLink v-for="entry in group.visible" :key="entry.kind + ':' + entry.id" class="search-item search-entry"
              :href="entry.href" :uni-path="entry.uniPath" @follow="close">
              <WikiImage v-if="entry.icon" class="search-entry-icon" :src="asset(entry.icon)" alt="" loading="lazy" />
              <span class="search-entry-name"><strong class="search-key">{{ entry.name }}</strong>
                <small class="search-entry-sub" v-if="entry.en || entry.sub">{{ [entry.en, entry.sub].filter(Boolean).join(' · ') }}</small>
              </span>
              <span class="tag tag-xs">{{ group.label }}</span>
            </WikiLink>
          </template>
          <WikiButton v-if="mobile && mobileLimit < total" type="button"
            class="btn btn-secondary btn-sm search-more" @click="appendResults">继续加载结果</WikiButton>
          <WikiButton v-else-if="!mobile && hasMore" type="button"
            class="btn btn-secondary btn-sm search-more" @click="limit += 30">显示更多结果</WikiButton>
        </div>
        </scroll-view>
      </div>
    </div>
  </WikiDialog>
</template>

<style scoped>
.search-content { margin-top: 14px; }
.search-scroll { display: block; margin-top: 10px; height: auto; }
.search-scroll-mobile { height: 50vh; }
/* 仅外层 scroll-view 滚动，避免手账通用限高拦截触底事件。 */
.search-scroll-mobile .journal-results { margin-top: 0; max-height: none; overflow: visible; }
.journal-results { display: flex; flex-direction: column; gap: 4px; }
.search-scroll-desktop { max-height: 50vh; overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain; }
.journal-results .search-entry { flex: none; gap: 10px; padding: 9px 13px; border-radius: 13px; background: var(--paper-bg); font-size: 13.5px; }
.search-group-title { margin: 14px 0 7px; font-size: 12.5px; font-weight: 900; color: var(--ink-muted); }
.search-empty-hint { padding: 20px 14px; border-radius: 16px; background: var(--paper-bg); color: var(--ink-2); font-size: 13.5px; line-height: 1.65; text-align: center; }
.search-key { display: inline; font-weight: 800; }
.search-entry-icon { width: 24px; height: 24px; object-fit: contain; flex: none; }
.search-entry-name { flex: 1; min-width: 0; }
.search-entry-sub { margin-inline-start: 8px; color: var(--ink-muted); }
.search-entry .tag { flex: none; }
.search-more { align-self: flex-start; margin-top: 10px; }
</style>
