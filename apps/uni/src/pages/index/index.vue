<script setup lang="ts">
import { computed, ref, watchPostEffect } from "vue";
import { onHide, onLoad, onShow, onUnload } from "@dcloudio/uni-app";
import { seasonCover } from "../../../../../src/lib/asset-url";
import { IMPORT_ORIGIN } from "../../../../../src/lib/journal-backup";
import { sortCodes } from "../../../../../src/lib/redeem-codes";
import { SITE_NAME } from "../../../../../src/lib/site";
import CodexHub from "../../components/CodexHub.vue";
import HomeTimeline from "../../components/HomeTimeline.vue";
import WikiIcon from "../../components/WikiIcon.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";
import { loadVersionedData } from "../../shared/data";
import { collectionProgress, collectionScore, gameClock, gameDate, isCurrent, type Activity, type HomeData, type Season } from "../../shared/home";
import { isCollected, toggleCollected } from "../../shared/journal";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";

const home = ref<HomeData>();
const season = ref<Season>();
const failed = ref(false);
const now = ref(Date.now());
const region = ref("国服");
const copied = ref("");
const announcementOpen = ref(false);
const chapterIndex = ref(0);
const journalImport = ref<string>();
const star = asset("official/star-brown.png");
let anchor = "";
let timer: ReturnType<typeof setInterval> | undefined;

const chapters = computed(() => season.value?.chapters ?? []);
const chapter = computed(() => chapters.value[chapterIndex.value]);
const coverPath = computed(() => chapter.value?.photoImage || chapter.value?.cardImage);
const variants = computed(() => seasonCover(coverPath.value));
const cover = computed(() => coverPath.value ? asset(variants.value?.full ?? coverPath.value) : "");
const coverSrcset = computed(() => variants.value ? `${asset(variants.value.small)} 720w, ${cover.value} 1100w` : undefined);
const clock = computed(() => gameClock(new Date(now.value)));
const codes = computed(() => sortCodes(home.value?.codes.map(code => ({ ...code, redeemed: isCollected("codes", code.code) })) ?? [], now.value));
const regionCodes = computed(() => codes.value.filter(code => (code.region === "国服") === (region.value === "国服")));
const regionCount = (item: string) => codes.value.filter(code => (code.region === "国服") === (item === "国服")).length;
// #ifdef H5
const codeList = ref<HTMLElement>();
watchPostEffect(onCleanup => {
  if (!codeList.value || !regionCodes.value.length) return;
  const list = codeList.value;
  const tickets = [...list.querySelectorAll<HTMLElement>(".home-cn-code-ticket")];
  const fit = () => {
    let rows = 0;
    let last: HTMLElement | undefined;
    for (const ticket of tickets) {
      if (ticket.offsetTop !== last?.offsetTop && ++rows > 3) break;
      last = ticket;
    }
    if (last) list.style.setProperty("--code-list-height", last.offsetTop + last.offsetHeight + 1 + "px");
  };
  const observer = new ResizeObserver(fit);
  observer.observe(list);
  tickets.forEach(ticket => observer.observe(ticket));
  fit();
  onCleanup(() => { observer.disconnect(); list.style.removeProperty("--code-list-height"); });
});
// #endif
const metrics = computed(() => home.value ? [...home.value.homepageMetrics, {
  category: "achievement-tiers", key: "achievement-tiers", label: "成就档位", shortLabel: "成就档位",
  href: "/achievements/", total: home.value.meta.counts.achievementTiers,
}] : []);
const dashboard = computed(() => metrics.value.map(entry => {
  const done = collectionProgress(entry);
  return { ...entry, done, percent: entry.total ? Math.round(done * 100 / entry.total) : 0, score: collectionScore(entry) };
}));
const totals = computed(() => dashboard.value.reduce((sum, row) => ({ done: sum.done + row.done, total: sum.total + row.total }), { done: 0, total: 0 }));

function changeChapter(delta: number) {
  chapterIndex.value = (chapterIndex.value + delta + chapters.value.length) % chapters.value.length;
}

async function load() {
  failed.value = false;
  await Promise.all([
    loadVersionedData<HomeData>("home").then(data => { home.value = data; }),
    loadVersionedData<{ season: Season }>("world").then(data => { season.value = data.season; }),
  ]).then(() => scrollToAnchor(anchor), () => { failed.value = true; });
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

async function copyCode(value: string, id: string) {
  if (!value) return;
  // #ifdef H5
  const copyFailed = () => uni.showToast({ title: "复制失败，请手动复制", icon: "none" });
  if (!navigator.clipboard) return copyFailed();
  await navigator.clipboard.writeText(value).then(() => { copied.value = id; }, copyFailed);
  // #endif
  // #ifndef H5
  uni.setClipboardData({ data: value, success: () => { copied.value = id; } });
  // #endif
}

async function shareCodes() {
  const title = `星布谷地 ${region.value}兑换码`;
  const lines = regionCodes.value.map(code => [code.code, code.reward].filter(Boolean).join("  "));
  // #ifdef H5
  const list = codeList.value!;
  const content = list.parentElement!.cloneNode(false) as HTMLElement;
  const header = content.cloneNode(false) as HTMLElement;
  header.className = "today-block-head";
  const heading = document.createElement("strong");
  heading.className = "today-block-title";
  heading.textContent = title;
  header.append(heading);
  const cards = list.cloneNode(true) as HTMLElement;
  cards.style.removeProperty("--code-list-height");
  cards.querySelectorAll(".home-cn-code-redeem, .home-cn-code-copy-hint").forEach(node => node.remove());
  cards.querySelectorAll(".is-redeemed").forEach(node => node.classList.remove("is-redeemed"));
  content.append(header, cards);
  const { openShareImage } = await import("../../../../../src/scripts/share-image");
  await openShareImage({ title, lines, content }, title => uni.showToast({ title, icon: "none" }));
  // #endif
  // #ifndef H5
  await copyCode([title, ...lines, SITE_NAME + " https://xbgd.pid.im"].join("\n"), "all");
  // #endif
}

function activityStatus(activity: Activity) {
  if (isCurrent(activity, now.value)) return "进行中";
  return activity.startTime && Date.parse(activity.startTime) > now.value ? "即将开始" : "已结束";
}
</script>

<template>
  <WikiShell active="/" :journal-import="journalImport" @import-finished="finishImport" v-slot="{ openJournal }">
    <h1 class="sr-only">{{ SITE_NAME }}</h1>
    <section class="home-journal" aria-labelledby="journal-title">
      <view class="storybook-spread">
        <view class="spread-left-page home-season-left">
          <view class="journal-left-head">
            <h2 id="journal-title" class="spread-title">今日谷地手账 <text class="spread-title-ribbon">JOURNAL</text></h2>
            <view class="journal-live-strip" aria-label="当前实时时间与季节">
              <text class="journal-live-clock">{{ clock.time }}</text>
              <text class="journal-live-tag">{{ clock.period }}</text>
              <text class="journal-live-tag">{{ clock.season }}</text>
              <text v-if="season" class="journal-live-season">{{ season.name }} · {{ season.subtitle }}</text>
            </view>
          </view>
          <view id="homeCodesDesk" class="today-desk-codes-block home-left-codes">
            <view class="today-block-head">
              <view class="today-block-title">
                <image :src="asset('official/mascot-gift.png')" mode="aspectFit" />
                <text>福利兑换码</text><text v-if="home" class="today-time-pill">核验 {{ home.updatedAt }}</text>
              </view>
              <view class="home-code-actions">
                <button v-if="regionCodes.length" type="button" class="home-code-region-tab home-code-share"
                  @click="shareCodes">{{ copied === 'all' ? '已复制全部' : '分享所有兑换码' }} <span>（{{ region }}）</span></button>
                <view class="home-code-region-tabs" role="group" aria-label="切换区服兑换码">
                  <button v-for="item in ['国服', '国际服']" :key="item" type="button" class="home-code-region-tab"
                    :class="{ 'is-active': region === item }" :aria-pressed="region === item" @click="region = item">{{ item }}{{ regionCount(item) ? " (" + regionCount(item) + ")" : "" }}</button>
                </view>
              </view>
            </view>
            <view v-if="failed" class="wiki-row"><text>首页数据加载失败</text><button class="wiki-button" @click="load">重试</button></view>
            <text v-else-if="!home" class="wiki-muted">正在读取谷地手账…</text>
            <div v-else ref="codeList" class="home-cn-codes-scroll" role="region" aria-label="兑换码列表" tabindex="0">
              <text v-if="!regionCodes.length" class="wiki-muted">暂无有效兑换码</text>
              <article v-for="code in regionCodes" :id="'home-code-' + code.id" :key="code.id" role="button" tabindex="0"
                class="home-cn-code-ticket" :class="{ 'is-redeemed': isCollected('codes', code.code) }" :title="'点击复制兑换码 ' + code.code"
                @click="copyCode(code.code, code.id)" @keydown.enter.self.prevent="copyCode(code.code, code.id)"
                @keydown.space.self.prevent="copyCode(code.code, code.id)">
                <view class="home-cn-code-top">
                  <view class="home-cn-code-title-line">
                    <code>{{ code.code }}</code>
                    <text v-if="code.validityType !== 'unmarked'" class="card-tier-pill home-cn-code-validity">{{ code.validityType === 'limited' ? '限时' : '长期' }}</text>
                  </view>
                  <button type="button" class="entry-icon-btn is-collect home-cn-code-redeem" aria-label="标记已兑换" title="标记已兑换"
                    :aria-pressed="isCollected('codes', code.code)" @click.stop="toggleCollected('codes', code.code)"><WikiIcon name="check" /></button>
                </view>
                <text class="home-cn-code-reward">{{ code.reward }}</text>
                <view class="home-cn-code-sub">
                  <text class="home-cn-code-hint">{{ code.validityType === 'unmarked' ? '截止时间未知' : code.endLabel || '长期有效' }}</text>
                  <text class="home-cn-code-copy-hint" aria-hidden="true">{{ copied === code.id ? '已复制' : '点击复制' }}</text>
                </view>
              </article>
            </div>
            <view v-for="guide in home?.redeemGuide?.filter(item => item.region === region)" :key="guide.region" class="home-redeem-guide">
              <view class="home-redeem-guide-line">
                <strong>{{ guide.region }}兑换路径：</strong>{{ guide.steps }}
                <view v-if="guide.pc">PC：{{ guide.pc }}</view><view v-if="guide.touch">移动端：{{ guide.touch }}</view>
              </view>
            </view>
          </view>
        </view>

        <view class="spread-right-page home-today-desk">
          <view class="right-page-header">
            <view class="right-page-title"><image class="official-star-bullet" :src="star" mode="aspectFit" />谷地生活便笺</view>
            <WikiLink class="home-catch-pill" href="/creatures/?now=1">此刻可抓 ↗</WikiLink>
          </view>
          <template v-if="chapter && season">
            <view class="scrapbook-photo-card">
              <WikiLink :href="'/world/#chapter-' + chapter.id" class="scrapbook-photo-frame">
                <!-- #ifdef H5 -->
                <img v-if="cover" :src="cover" :srcset="coverSrcset" sizes="(max-width: 1040px) calc(100vw - 64px), 550px"
                  fetchpriority="high" :alt="chapter.title" />
                <!-- #endif -->
                <!-- #ifndef H5 -->
                <image v-if="cover" :src="cover" mode="aspectFill" :aria-label="chapter.title" class="chapter-photo" />
                <!-- #endif -->
                <view class="home-season-scrim" />
                <view class="home-season-overlay">
                  <view class="home-season-badges">
                    <text class="season-glass-pill">{{ season.name }} · {{ season.subtitle }}</text>
                    <text class="tag tag-gold">{{ chapter.volume }}</text><text class="tag tag-blue">{{ chapter.taskCount }} 步任务</text>
                  </view>
                  <view class="home-season-caption">
                    <h2>{{ chapter.title }}</h2><p>{{ chapter.summary.replace(/\n+/g, " ") }}</p>
                  </view>
                </view>
              </WikiLink>
              <template v-if="chapters.length > 1">
                <button class="home-season-arrow is-prev" type="button" aria-label="上一章" title="上一章" @click="changeChapter(-1)">
                  <!-- #ifdef H5 --><img :src="asset('official/arrow-left.png')" alt="" /><!-- #endif -->
                  <!-- #ifndef H5 -->‹<!-- #endif -->
                </button>
                <button class="home-season-arrow is-next" type="button" aria-label="下一章" title="下一章" @click="changeChapter(1)">
                  <!-- #ifdef H5 --><img :src="asset('official/arrow-right.png')" alt="" /><!-- #endif -->
                  <!-- #ifndef H5 -->›<!-- #endif -->
                </button>
              </template>
            </view>
            <view v-if="chapters.length > 1" class="home-season-dots home-season-dots-under" role="group" aria-label="章节目录"
              :style="{ gridTemplateColumns: 'repeat(' + Math.min(chapters.length, 3) + ', minmax(0, 1fr))' }">
              <button v-for="(item, index) in chapters" :key="item.id" type="button" class="home-season-dot"
                :class="{ 'is-active': index === chapterIndex }" :aria-pressed="index === chapterIndex" :aria-label="item.title"
                @click="chapterIndex = index"><span>{{ String(index + 1).padStart(2, "0") }}</span><b>{{ item.title }}</b></button>
            </view>
          </template>
        </view>
      </view>
    </section>

    <template v-if="home">
      <HomeTimeline :home="home" :now="now" />
      <section id="collection" class="wiki-section">
        <view id="wikiProgressSection" class="progress-storybook-board">
          <view class="section-head progress-section-head">
            <view class="section-title-group">
              <image class="official-star-bullet" :src="star" mode="aspectFit" />
              <h2 class="section-title">我的小星球标记进度</h2>
              <text class="progress-total-pill">{{ totals.done }} / {{ totals.total }} 项可追踪条目</text>
            </view>
            <button class="btn btn-secondary btn-sm" type="button" @click="openJournal('backup')">
              <WikiIcon name="backup" class="progress-export-icon" />
              <span class="progress-export-label">导出<span class="progress-export-extra">手账进度</span></span>
            </button>
          </view>
          <view class="progress-grid progress-grid-compact">
            <WikiLink v-for="entry in dashboard" :key="entry.category" :href="entry.href" class="progress-item-card">
              <view class="progress-ring" :style="{ '--p': entry.percent + '%' }"><span>{{ entry.percent }}%</span></view>
              <view class="progress-card-top">
                <view class="progress-card-label">
                  <!-- #ifdef H5 --><img :src="star" alt="" /><!-- #endif -->
                  <!-- #ifndef H5 --><image class="official-star-bullet" :src="star" mode="aspectFit" /><!-- #endif -->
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
        <!-- #ifndef H5 -->
        <CodexHub :entries="home.codexHubEntries" class="home-codex-hub" />
        <!-- #endif -->
      </section>

      <section id="homeEventsSection" class="wiki-section event-poster">
        <view class="section-head"><view class="section-title-group">
          <image class="official-star-bullet" :src="star" mode="aspectFit" /><h2 class="section-title">官方网页活动</h2>
          <text class="section-sub">起止时间已核对官方活动规则，点击「前往参与」即可直达活动页</text>
        </view></view>
        <view class="grid grid-2">
          <article v-for="activity in home.activities" :id="activity.id" :key="activity.id" class="event-poster-card">
            <view class="event-poster-hero" :class="'event-poster-' + (activity.color || 'gold')"
              :style="activity.coverImage ? { backgroundImage: 'url(' + asset(activity.coverImage) + ')' } : undefined">
              <view class="event-poster-scrim" />
              <view class="event-poster-overlay">
                <view class="card-meta">
                  <text class="tag" :class="isCurrent(activity, now) ? 'tag-green' : activityStatus(activity) === '已结束' ? 'tag-gray' : 'tag-blue'">{{ activityStatus(activity) }}</text>
                  <text class="tag tag-blue">{{ [activity.region, activity.category].filter(Boolean).join(' · ') }}</text>
                  <text v-if="activity.badge" class="tag tag-gold">{{ activity.badge }}</text>
                </view>
                <view class="event-poster-bottom">
                  <view><h3 class="event-poster-title">{{ activity.title }}</h3>
                    <p class="event-poster-time">{{ activity.startLabel }} ～ {{ activity.endLabel }}</p>
                  </view>
                  <!-- #ifdef H5 -->
                  <a v-if="activity.url" class="btn btn-primary btn-sm" :href="activity.url" target="_blank" rel="noopener noreferrer">
                    <span>前往参与 ↗</span><img class="btn-corner-star" :src="asset('official/star-cream.png')" alt="" />
                  </a>
                  <!-- #endif -->
                  <!-- #ifndef H5 -->
                  <WikiLink v-if="activity.url" class="btn btn-primary btn-sm" :href="activity.url">前往参与 ↗</WikiLink>
                  <!-- #endif -->
                </view>
              </view>
            </view>
            <view v-if="activity.summary" class="event-poster-body">
              <p class="detail-text">{{ activity.summary }}</p>
              <view v-if="activity.rewards?.length">
                <view class="kv-label" style="margin-bottom:6px">活动奖励</view>
                <view class="mat-list"><text v-for="reward in activity.rewards" :key="reward" class="mat-pill">{{ reward }}</text></view>
              </view>
              <view v-if="activity.rules?.length" class="event-rules-details">
                <view class="kv-label">官方参与规则与领奖说明</view>
                <ul><li v-for="rule in activity.rules" :key="rule">{{ rule }}</li></ul>
              </view>
            </view>
          </article>
        </view>
      </section>
      <!-- #ifndef H5 -->
      <section class="wiki-section home-announcement">
        <button class="wiki-button" :aria-expanded="announcementOpen" @click="announcementOpen = !announcementOpen">
          谷地公告 · {{ home.announcement.date }}
        </button>
        <view v-if="announcementOpen" class="wiki-stack">
          <view v-for="[title, text] in home.announcement.entries" :key="title">
            <text class="wiki-bold">{{ title }}</text>　{{ text }}
          </view>
        </view>
      </section>
      <!-- #endif -->
    </template>
  </WikiShell>
</template>

<style scoped>
.home-codex-hub { margin-top: 10px; }
.chapter-photo { width: 100%; height: 100%; }
.progress-section-head { margin: 0; }
</style>
