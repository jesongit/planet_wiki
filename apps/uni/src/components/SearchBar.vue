<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { asset } from "../shared/assets";
import { loadVersionedData } from "../shared/data";
import { navigateToUni } from "../shared/routes";
import { searchKindLabels, searchWiki, type SearchEntry } from "../shared/search";
import WikiLink from "./WikiLink.vue";

const emit = defineEmits<{ close: [] }>();
const loading = ref(false);
const error = ref(false);
const entries = ref<SearchEntry[]>();
const keyword = ref("");
const results = computed(() => searchWiki(entries.value ?? [], keyword.value));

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

onMounted(show);
</script>

<template>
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
</template>

<style scoped>
.search-dialog { max-width: 44rem; }
.panel-search-box { margin-top: 14px; }
.search-field { flex: 1; }
.search-status { padding-top: 12px; }
.search-results { height: min(50vh, 28rem); }
.search-result { margin-bottom: 4px; }
.search-icon { width: 38px; height: 38px; flex: none; }
</style>
