<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { asset } from "../shared/assets";
import { loadVersionedData } from "../shared/data";
import { navigateToUni } from "../shared/routes";
import { searchKindLabels, searchWiki, type SearchEntry } from "../shared/search";
import WikiLink from "./WikiLink.vue";
// #ifdef H5
import { NativeButton, NativeInput } from "./NativeControls";
// #endif

const emit = defineEmits<{ close: [] }>();
const loading = ref(false);
const error = ref(false);
const entries = ref<SearchEntry[]>();
const keyword = ref("");
const results = computed(() => searchWiki(entries.value ?? [], keyword.value));
// #ifdef H5
const dialog = ref<HTMLDialogElement>();
const searchInput = ref<InstanceType<typeof NativeInput>>();
const resultsRoot = ref<HTMLElement>();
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

function updateKeyword(event: Event) {
  keyword.value = (event.target as HTMLInputElement).value;
  limit.value = 12;
  if (keyword.value.trim() && !error.value) void show();
}

function moveFocus(event: KeyboardEvent) {
  if (event.isComposing || !["Enter", "ArrowDown", "ArrowUp"].includes(event.key)) return;
  const links = [...(resultsRoot.value?.querySelectorAll<HTMLAnchorElement>("a.search-item") ?? [])];
  if (!links.length) return;
  const input = searchInput.value?.$el;
  if (event.key === "Enter") {
    if (event.target === input) {
      event.preventDefault();
      links[0].click();
    }
    return;
  }
  if (event.target !== input && !links.includes(event.target as HTMLAnchorElement)) return;
  event.preventDefault();
  const index = links.indexOf(document.activeElement as HTMLAnchorElement);
  const next = event.key === "ArrowDown" ? (index + 1) % links.length : index <= 0 ? links.length - 1 : index - 1;
  links[next].focus();
}

function closeOnEscape(event: KeyboardEvent) {
  if (event.isComposing) return;
  event.preventDefault();
  event.stopPropagation();
  dialog.value?.close();
}
// #endif

async function show() {
  if (entries.value || loading.value) return;
  error.value = false;
  loading.value = true;
  await loadVersionedData<SearchEntry[]>("searchIndex").then(value => { entries.value = value; }, () => { error.value = true; });
  loading.value = false;
}

function select(entry: SearchEntry) {
  emit("close");
  navigateToUni(entry.uniPath);
}

onMounted(() => {
  // #ifdef H5
  dialog.value?.showModal();
  searchInput.value?.$el.focus();
  // #endif
  // #ifndef H5
  void show();
  // #endif
});
</script>

<template>
  <!-- #ifdef H5 -->
  <dialog ref="dialog" data-panel="search" aria-labelledby="panel-search" @close="emit('close')" @click.self="dialog?.close()"
    @keydown.esc="closeOnEscape">
    <div class="journal-panel">
      <header class="journal-panel-header">
        <div class="journal-panel-title-wrap">
          <div class="journal-panel-title-row">
            <img class="official-star-bullet" :src="asset('official/star-brown.png')" alt="" />
            <h2 id="panel-search">全站极速搜索</h2>
          </div>
          <p class="journal-panel-hint">动物、菜谱、家具、外观、友邻、兑换码与攻略问答</p>
        </div>
        <NativeButton class="icon-btn" type="button" aria-label="关闭" @click="dialog?.close()">✕</NativeButton>
      </header>
      <div data-panel-content="search" @keydown="moveFocus">
        <div class="panel-search-box">
          <NativeInput ref="searchInput" type="search" class="input-box" autofocus aria-label="搜索关键词"
            placeholder="搜索名称、ID、拼音首字母或兑换码…" @input="updateKeyword" />
        </div>
        <div ref="resultsRoot" class="journal-results">
          <div v-if="!keyword.trim()" class="search-empty-hint">输入关键词即可跨全站检索，例如：<strong>三色锦鲤</strong>、<strong>ssjl</strong>、<strong>41001</strong>、<strong>XBGD1204</strong></div>
          <template v-else-if="error">
            <div class="search-empty-hint">图鉴加载失败，请稍后重试</div>
            <NativeButton type="button" class="btn btn-primary btn-sm" @click="show">重试</NativeButton>
          </template>
          <div v-else-if="loading" class="search-empty-hint" role="status">正在加载全站搜索索引…</div>
          <div v-else-if="!groups.length" class="search-empty-hint" role="status">没有找到匹配条目，换个关键词试试吧</div>
          <template v-for="[group, rows] in groups" v-else :key="group">
            <h3 class="search-group-title">{{ group }} · {{ rows.length }}</h3>
            <WikiLink v-for="entry in rows.slice(0, limit)" :key="entry.kind + ':' + entry.id" class="search-item search-entry"
              :href="entry.href" :uni-path="entry.uniPath" @follow="dialog?.close()">
              <img v-if="entry.icon" class="search-entry-icon" :src="asset(entry.icon)" alt="" loading="lazy" />
              <span class="search-entry-name"><strong>{{ entry.name }}</strong>
                <small v-if="entry.en || entry.sub">{{ [entry.en, entry.sub].filter(Boolean).join(' · ') }}</small>
              </span>
              <span class="tag tag-xs">{{ group }}</span>
            </WikiLink>
          </template>
          <NativeButton v-if="groups.some(([, rows]) => rows.length > limit)" type="button"
            class="btn btn-secondary btn-sm search-more" @click="limit += 30">显示更多结果</NativeButton>
        </div>
      </div>
    </div>
  </dialog>
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <view class="wiki-modal-backdrop" @click.self="emit('close')">
    <view class="modal wiki-modal journal-panel search-dialog" role="dialog" aria-modal="true" aria-label="全站搜索">
      <view class="journal-panel-header">
        <view class="journal-panel-title-row">
          <image class="official-star-bullet" :src="asset('official/star-brown.png')" mode="aspectFit" />
          <text class="wiki-heading">全站搜索</text>
        </view>
        <button class="icon-btn" aria-label="关闭" @click="emit('close')">✕</button>
      </view>
      <view class="wiki-row panel-search-box">
        <input v-model="keyword" class="wiki-input input-box search-field" focus confirm-type="search"
          placeholder="名称、ID、图鉴编号或拼音" aria-label="全站搜索"
          @confirm="results.length && select(results[0])" />
      </view>
      <view v-if="loading" class="wiki-muted search-status">正在加载搜索索引…</view>
      <view v-else-if="error" class="search-status"><button class="wiki-button" @click="show">加载失败，重试</button></view>
      <view v-else-if="keyword.trim() && !results.length" class="wiki-muted search-status">没有匹配结果</view>
      <scroll-view v-else-if="results.length" scroll-y class="search-results journal-results">
        <WikiLink v-for="entry in results" :key="entry.kind + ':' + entry.id" class="search-result search-item"
          :href="entry.href" :uni-path="entry.uniPath" @follow="emit('close')">
          <image v-if="entry.icon" :src="asset(entry.icon)" class="search-icon" mode="aspectFit" lazy-load />
          <view class="wiki-grow">
              <text class="wiki-bold">{{ entry.name }}</text>
              <view v-if="entry.en || entry.sub" class="wiki-muted">{{ [entry.en, entry.sub].filter(Boolean).join(" · ") }}</view>
          </view>
          <text class="wiki-tag">{{ searchKindLabels[entry.kind] }}</text>
        </WikiLink>
      </scroll-view>
    </view>
  </view>
  <!-- #endif -->
</template>

<style scoped>
/* #ifdef H5 */
.journal-results { overflow-x: hidden; }
.search-entry-icon { width: 24px; height: 24px; object-fit: contain; flex: none; }
.search-entry-name { flex: 1; min-width: 0; }
.search-entry-name small { margin-inline-start: 8px; color: var(--ink-muted); }
.search-entry .tag { flex: none; }
.search-more { align-self: flex-start; margin-top: 10px; }
/* #endif */
/* #ifndef H5 */
.search-dialog { max-width: 44rem; }
.panel-search-box { margin-top: 14px; }
.search-field { flex: 1; }
.search-status { padding-top: 12px; }
.search-results { height: min(50vh, 28rem); }
.search-result { margin-bottom: 4px; }
.search-icon { width: 38px; height: 38px; flex: none; }
/* #endif */
</style>
