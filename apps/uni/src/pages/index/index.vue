<script setup lang="ts">
import { computed, ref, watchPostEffect } from "vue";
import { onHide, onLoad, onShow, onUnload } from "@dcloudio/uni-app";
import { homeNavigation } from "../../../../../src/lib/navigation";
import { IMPORT_ORIGIN } from "../../../../../src/lib/journal-backup";
import { SITE_NAME } from "../../../../../src/lib/site";
import HomeTimeline from "../../components/HomeTimeline.vue";
import WikiButton from "../../components/WikiButton.vue";
import WikiIcon from "../../components/WikiIcon.vue";
import WikiImage from "../../components/WikiImage.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";
import { loadVersionedData } from "../../shared/data";
// #ifndef H5
import { warmHome } from "../../shared/preload";
// #endif
import { collectionProgress, collectionScore, type HomeData } from "../../shared/home";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";
import { isCollected } from "../../shared/journal";
import { remainingSeasonCreatures, type SeasonPreview } from "./season-preview";

const leavingHref = "/creatures/?leaving=1&missing=1";
const shell = ref<{ openJournal(section: "backup"): void; openSearch(): void }>();
function search() { shell.value?.openSearch(); }
function exportJournal() { shell.value?.openJournal("backup"); }
const home = ref<HomeData & { seasonPreview?: SeasonPreview }>();
const failed = ref(false);
const now = ref(Date.now());
const remaining = computed(() => remainingSeasonCreatures(home.value?.seasonPreview, now.value, id => isCollected("creatures", id)));
const journalImport = ref<string>();
const star = asset("official/star-brown.png");
let anchor = "";
let timer: ReturnType<typeof setInterval> | undefined;

const metrics = computed(() => home.value ? [...home.value.homepageMetrics, {
  category: "achievement-tiers", key: "achievement-tiers", label: "成就档位", shortLabel: "成就档位",
  href: "/achievements/", total: home.value.meta.counts.achievementTiers,
}] : []);
const dashboard = computed(() => metrics.value.map(entry => {
  const done = collectionProgress(entry);
  return { ...entry, done, percent: entry.total ? Math.round(done * 100 / entry.total) : 0, score: collectionScore(entry) };
}));
const totals = computed(() => dashboard.value.reduce((sum, row) => ({ done: sum.done + row.done, total: sum.total + row.total }), { done: 0, total: 0 }));

async function load() {
  failed.value = false;
  try {
    const data = await loadVersionedData<HomeData>("home");
    home.value = data;
    // 旧活动链接由日程轴承接，小程序页面选择器不能直接查询子组件内的行。
    const calendar = anchor === "homeEventsSection" || data.milestones?.some(item => item.id === anchor)
      || data.activities.some(item => item.id === anchor);
    scrollToAnchor(calendar ? "homeCalendar" : anchor);
  } catch { failed.value = true; }
}

onLoad(options => {
  const query = pageOptions(options);
  anchor = query.anchor ?? "";
  if (query.import !== undefined) {
    const fragment = query.import === "z" && anchor ? "#" + anchor : "";
    journalImport.value = `${IMPORT_ORIGIN}?import=${encodeURIComponent(query.import)}${fragment}`;
    if (query.import === "z") anchor = "";
  }
  load();
});
// #ifndef H5
const shown = ref(false);
onShow(() => { shown.value = true; });
onHide(() => { shown.value = false; });
watchPostEffect(cleanup => {
  if (shown.value && home.value) cleanup(warmHome());
});
// #endif
onShow(() => {
  now.value = Date.now();
  timer = setInterval(() => { now.value = Date.now(); }, 30000);
});
onHide(() => clearInterval(timer));
onUnload(() => clearInterval(timer));

function finishImport() {
  journalImport.value = undefined;
  // #ifdef H5
  const url = new URL(window.location.href);
  if (url.searchParams.get("import") === "z") url.hash = "";
  url.searchParams.delete("import");
  window.history.replaceState(window.history.state, "", url);
  // #endif
}

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

const shareOptions = { path: "/pages/index/index", title: "星布谷星笺" };
onShareAppMessage(() => shareCard(shareOptions));
onShareTimeline(() => shareTimeline(shareOptions));
// #endif
</script>

<template>
  <WikiShell ref="shell" active="/" :journal-import="journalImport" @import-finished="finishImport">
    <h1 class="sr-only">{{ SITE_NAME }}</h1>
    <WikiButton class="home-quick-search" type="button" aria-haspopup="dialog" @click="search">
      <WikiIcon name="search" />全站搜索<text class="home-search-hint">中英文名称、拼音或 ID</text>
    </WikiButton>
    <nav class="home-directory" aria-labelledby="home-directory-title">
      <h2 id="home-directory-title" class="home-directory-title">
        <WikiImage alt="" class="official-star-bullet" :src="star" mode="aspectFit" />快捷菜单
      </h2>
      <view class="home-directory-groups">
        <view v-for="group in homeNavigation" :key="group.label" class="home-directory-group" :class="['home-directory-' + group.tone, { 'home-directory-wide': group.links.length > 4 }]">
          <h3 class="home-directory-heading">
            <WikiImage class="home-directory-icon" :src="asset(group.icon)" mode="aspectFit" alt="" />{{ group.label }}
          </h3>
          <WikiLink v-for="link in group.links" :key="link[1]" class="home-directory-link" :href="link[1]">
            {{ link[0] }}<text class="home-directory-arrow" aria-hidden="true">›</text>
          </WikiLink>
        </view>
      </view>
    </nav>

    <view v-if="failed" class="wiki-row"><text>首页数据加载失败</text><WikiButton class="wiki-button" @click="load">重试</WikiButton></view>
    <template v-else-if="home">
      <view id="homeCalendar"><HomeTimeline :home="home" :now="now" /></view>
      <section id="collection" class="wiki-section">
        <view id="wikiProgressSection" class="progress-storybook-board">
          <view class="section-head progress-section-head">
            <view class="section-title-group">
              <WikiImage alt="" class="official-star-bullet" :src="star" mode="aspectFit" />
              <h2 class="section-title">我的小星球标记进度</h2>
              <text class="progress-total-pill">{{ totals.done }} / {{ totals.total }} 项可追踪条目</text>
            </view>
            <WikiButton class="btn btn-secondary btn-sm" aria-label="导出手账进度" type="button" @click="exportJournal">
              <WikiIcon name="backup" class="progress-export-icon" />
              <span class="progress-export-label">导出<span class="progress-export-extra">手账进度</span></span>
            </WikiButton>
          </view>
          <WikiLink v-if="remaining !== undefined" class="home-leaving" :href="leavingHref">
            <text>换季将离开的常规生物</text>
            <text>{{ remaining ? remaining + ' 种未标记' : '已全部标记' }} ›</text>
          </WikiLink>
          <view class="progress-grid progress-grid-compact">
            <WikiLink v-for="entry in dashboard" :key="entry.category" :href="entry.href" class="progress-item-card">
              <view class="progress-ring" :style="{ '--p': entry.percent + '%' }"><span class="progress-ring-label">{{ entry.percent }}%</span></view>
              <view class="progress-card-top">
                <view class="progress-card-label">
                  <WikiImage class="progress-card-star" :src="star" mode="aspectFit" alt="" />
                  <text>{{ entry.shortLabel }}</text>
                </view>
                <view class="progress-card-val">{{ entry.done }}/{{ entry.total }}
                  <text v-if="'scores' in entry && entry.scores" class="collection-score">({{ entry.score }})</text>
                  <text v-else> ({{ entry.percent }}%)</text>
                </view>
              </view>
              <view class="flat-bar"><view class="flat-bar-fill" :style="{ width: entry.percent + '%' }" /></view>
            </WikiLink>
          </view>
        </view>
      </section>
    </template>
  </WikiShell>
</template>
