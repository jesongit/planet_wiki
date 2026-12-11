<script setup lang="ts">
// #ifdef H5
import ZoomPhoto from "../../components/ZoomPhoto.vue";
// #endif
import { computed, getCurrentInstance, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
// #ifdef H5
import CatalogCard from "../../components/CatalogCard.vue";
// #endif
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";
import { loadVersionedData } from "../../shared/data";
import { scrollToAnchor } from "../../shared/links";
import { creatureDetailUrl, navigateToLegacy, pageOptions } from "../../shared/routes";
import { matchesTerms, searchTerms } from "../../shared/search";

interface World {
  season: {
    name: string; subtitle: string; passName: string; passDesc: string;
    volumes: { id: number; name: string; summary: string; nameEn: string; summaryEn: string }[];
    chapters: {
      id: number; title: string; titleEn: string; summary: string; volume: string; taskCount: number;
      cardImage: string | null; photoImage: string | null; questTitles: { id: number; title: string }[];
    }[];
  };
  islands: {
    id: number; name: string; nameEn: string; region: string; theme: string; themeRaw?: string; images: { url: string }[];
    creatures: { creatureId: number; name: string; en: string; icon?: string }[];
  }[];
  activities: { id: number; name: string; titleEn: string; desc: string; ctaText: string | null; images: { url: string }[] }[];
  tvShopping: { channel: string; items: { id: number; name: string; anchor: string; icon?: string }[] }[];
}

const owner = getCurrentInstance()?.proxy;
const world = ref<World>();
const failed = ref(false);
const keyword = ref("");
const terms = computed(() => searchTerms(keyword.value));
const sections = [
  { id: "season", label: "奇季章节" }, { id: "islands", label: "星海岛屿" },
  { id: "activities", label: "奇季活动" }, { id: "tv", label: "电视购物" },
];
const chapters = computed(() => world.value?.season.chapters.filter(chapter => matchesTerms(terms.value,
  world.value?.season.name, chapter.title, chapter.titleEn, chapter.summary, chapter.volume, chapter.id,
  ...chapter.questTitles.map(task => task.title))) ?? []);
const volumes = computed(() => world.value?.season.volumes.filter(volume =>
  chapters.value.some(chapter => chapter.volume === volume.name) ||
  matchesTerms(terms.value, volume.name, volume.nameEn, volume.summary, volume.summaryEn)) ?? []);
const islands = computed(() => world.value?.islands.filter(island => matchesTerms(terms.value,
  island.name, island.nameEn, island.region, island.theme, island.id,
  ...island.creatures.flatMap(creature => [creature.name, creature.en]))) ?? []);
const activities = computed(() => world.value?.activities.filter(activity => matchesTerms(terms.value,
  activity.name, activity.titleEn, activity.desc, activity.id)) ?? []);
const tvAnchor = (group: number, item: number) => `tv-item-${group}-${item}`;
const tv = computed(() => world.value?.tvShopping.flatMap((group, groupIndex) => {
  const items = group.items.map((item, index) => ({ ...item, target: tvAnchor(groupIndex, index) })).filter(item =>
    matchesTerms(terms.value, group.channel, item.name, item.id));
  return items.length ? [{ channel: group.channel, items }] : [];
}) ?? []);

function jump(id: string) {
  // #ifdef H5
  window.history.replaceState(window.history.state, "", "#" + id);
  // #endif
  scrollToAnchor(id, owner);
}

const expandedIsland = ref<number>();
const showShopping = ref(false);
const star = asset("official/star-brown.png");
const chapterImages = (chapter: World["season"]["chapters"][number]) =>
  [chapter.cardImage, chapter.photoImage].filter((path): path is string => Boolean(path));
const islandRegions = computed(() => {
  const groups = new Map<string, typeof islands.value>();
  for (const island of islands.value) {
    if (!groups.has(island.region)) groups.set(island.region, []);
    groups.get(island.region)!.push(island);
  }
  return [...groups];
});

onLoad(options => {
  const { q, anchor } = pageOptions(options);
  // #ifdef H5
  if (anchor === "tv" || anchor?.startsWith("tv-")) {
    navigateToLegacy("/loomix-shopping/" + (anchor === "tv" ? "" : "#" + anchor));
    return;
  }
  // #endif
  keyword.value = q ?? "";
  loadVersionedData<World>("world").then(data => {
    world.value = data;
    if (!anchor) return;
    showShopping.value = anchor === "tv" || anchor.startsWith("tv-");
    const group = data.tvShopping.findIndex(entry => entry.items.some(item => item.anchor === anchor));
    const target = group < 0 ? anchor : tvAnchor(group, data.tvShopping[group].items.findIndex(item => item.anchor === anchor));
    scrollToAnchor(target, owner);
  }, () => { failed.value = true; });
});
</script>

<template>
  <WikiShell active="/world/">
    <!-- #ifdef H5 -->
    <h1 class="sr-only">星海奇季</h1>
    <p v-if="!world" role="status">{{ failed ? '星海奇季加载失败' : '正在读取星海奇季…' }}</p>
    <template v-else>
      <nav class="events-anchor-pills world-navigation" aria-label="星海奇季栏目">
        <a class="events-anchor-pill" href="#season" @click.prevent="jump('season')">❄️ 奇季 ({{ chapters.length }} 章)</a>
        <a class="events-anchor-pill" href="#islands" @click.prevent="jump('islands')">⛵ 星海岛屿 ({{ islands.length }})</a>
        <a class="events-anchor-pill" href="#activities" @click.prevent="jump('activities')">🎪 奇季活动 ({{ activities.length }})</a>
        <WikiLink class="events-anchor-pill" href="/loomix-shopping/">📺 络米购物</WikiLink>
      </nav>
      <section id="season" class="wiki-section">
        <header class="season-journal">
          <div class="season-intro"><h2>{{ world.season.name }}</h2><p class="season-subtitle">{{ world.season.subtitle }}</p>
            <div class="season-pass"><strong>{{ world.season.passName }}</strong><p>{{ world.season.passDesc }}</p></div></div>
          <nav class="chapter-album" aria-label="跳转到奇季章节">
            <a v-for="chapter in chapters" :key="chapter.id" :href="'#chapter-' + chapter.id" class="chapter-print"
              @click.prevent="jump('chapter-' + chapter.id)">
              <img v-if="chapter.photoImage || chapter.cardImage" :src="asset((chapter.photoImage || chapter.cardImage)!)" alt="" decoding="async" />
              <span>{{ chapter.title }}</span>
            </a>
          </nav>
        </header>
        <div v-if="volumes.length" class="grid grid-2 world-chapter-grid">
          <CatalogCard v-for="volume in volumes" :key="volume.id" :name="volume.name"><p class="detail-text wiki-prose">{{ volume.summary }}</p></CatalogCard>
        </div>
        <div class="grid grid-2 world-chapter-grid">
          <article v-for="chapter in chapters" :id="'chapter-' + chapter.id" :key="chapter.id" class="card season-chapter-card">
            <div v-if="chapterImages(chapter).length === 1" class="season-cover is-contain">
              <ZoomPhoto :path="chapterImages(chapter)[0]" :alt="chapter.title" />
            </div>
            <div v-else-if="chapterImages(chapter).length" class="media-grid-2">
              <div v-for="(path, index) in chapterImages(chapter)" :key="path" class="media-card-img is-contain">
                <ZoomPhoto :path="path" :alt="chapter.title + ' 配图 ' + (index + 1)" />
              </div>
            </div>
            <div class="card-head"><div><span class="tag tag-purple">{{ chapter.volume || '章节' }}</span>
              <h3 class="card-title world-chapter-title">{{ chapter.title }}</h3></div><span class="tag tag-blue">{{ chapter.taskCount }} 项任务</span></div>
            <p class="detail-text wiki-prose">{{ chapter.summary }}</p>
            <details v-if="chapter.questTitles.length" class="event-rules-details world-details">
              <summary>章节任务（{{ chapter.questTitles.length }} 项）</summary>
              <ol class="world-task-list"><li v-for="task in chapter.questTitles" :key="task.id"><span class="world-task-link">{{ task.title }}</span></li></ol>
            </details>
          </article>
        </div>
      </section>
      <section id="islands" class="wiki-section">
        <div class="section-head"><div class="section-title-group"><img class="official-star-bullet" :src="star" alt="" />
          <h2 class="section-title">星海岛屿一览</h2><span class="portal-count-pill">{{ islands.length }} 座</span></div>
          <WikiLink href="/starsea-travel/" class="today-block-link">查看星海地图与岛屿资源 →</WikiLink>
        </div>
        <section v-for="[region, rows] in islandRegions" :key="region" class="wiki-subsection">
          <h3 class="subsection-title"><span class="tag tag-blue">{{ region }}</span><span class="subsection-count">{{ rows.length }} 座岛屿</span></h3>
          <div class="grid grid-4">
            <CatalogCard v-for="island in rows" :id="'island-' + island.id" :key="island.id" :name="island.name" :sub="island.nameEn"
              :cover="island.images?.[0]?.url" class="island-mini-card">
              <template #head-right><span v-if="island.themeRaw" class="tag tag-green">{{ island.themeRaw }}</span></template>
              <details v-if="island.creatures.length" class="event-rules-details world-details">
                <summary>可找鱼虫（{{ island.creatures.length }} 条）</summary>
                <div class="mat-list world-creature-list">
                  <WikiLink v-for="creature in island.creatures" :key="creature.creatureId" :href="creatureDetailUrl(creature.creatureId)" class="mat-pill">
                    <img v-if="creature.icon" class="pill-icon" :src="asset(creature.icon)" alt="" loading="lazy" />{{ creature.name }}
                  </WikiLink>
                </div>
              </details>
            </CatalogCard>
          </div>
        </section>
      </section>
      <section id="activities" class="wiki-section">
        <div class="section-head"><div class="section-title-group"><img class="official-star-bullet" :src="star" alt="" />
          <h2 class="section-title">奇季游戏内活动</h2><span class="portal-count-pill">{{ activities.length }} 项</span></div>
          <WikiLink href="/#homeEventsSection" class="today-block-link">查看网页活动与兑换码 →</WikiLink>
        </div>
        <div class="grid grid-3">
          <CatalogCard v-for="activity in activities" :id="'activity-' + activity.id" :key="activity.id" :name="activity.name">
            <div v-if="activity.images.length" class="media-grid-2">
              <div v-for="image in activity.images" :key="image.url" class="media-card-img is-contain">
                <ZoomPhoto :path="image.url" :alt="activity.name + ' 配图'" />
              </div>
            </div>
            <p class="detail-text wiki-prose">{{ activity.desc || '暂无详细说明' }}</p>
          </CatalogCard>
        </div>
      </section>
    </template>
    <!-- #endif -->
    <!-- #ifndef H5 -->
    <view class="wiki-stack">
      <view class="filter-bar wiki-stack">
        <text class="wiki-title" role="heading" aria-level="1">星海奇季</text>
        <input v-model="keyword" class="wiki-input" placeholder="搜索章节、任务、岛屿、活动或电视商品" aria-label="搜索星海奇季" />
        <view class="events-anchor-pills" aria-label="星海奇季栏目">
          <WikiLink v-for="section in sections" :key="section.id" :href="'#' + section.id" inline class="events-anchor-pill"
            @follow="jump(section.id)">{{ section.label }}</WikiLink>
        </view>
      </view>
      <text v-if="!world" role="status">{{ failed ? "星海奇季加载失败" : "正在读取星海奇季…" }}</text>
      <template v-else>
        <view id="season" class="wiki-section wiki-stack">
          <view class="season-journal wiki-stack">
            <text class="wiki-heading" role="heading" aria-level="2">{{ world.season.name }} · {{ world.season.subtitle }}</text>
            <text>{{ chapters.length }} / {{ world.season.chapters.length }} 章 · {{ volumes.length }} / {{ world.season.volumes.length }} 卷</text>
            <text class="wiki-muted">{{ world.season.passName }} · {{ world.season.passDesc }}</text>
            <view class="chapter-album">
              <WikiLink v-for="chapter in chapters" :key="chapter.id" :href="'#chapter-' + chapter.id"
                inline class="chapter-print" @follow="jump('chapter-' + chapter.id)">{{ chapter.title }}</WikiLink>
            </view>
          </view>
          <view class="grid grid-2">
            <view v-for="volume in volumes" :key="volume.id" class="detail-sheet">
              <text class="wiki-heading" role="heading" aria-level="3">{{ volume.name }}</text>
              <text class="wiki-copy">{{ volume.summary }}</text>
            </view>
          </view>
          <view class="grid grid-2">
            <view v-for="chapter in chapters" :id="'chapter-' + chapter.id" :key="chapter.id" class="card season-chapter-card wiki-stack">
              <view v-if="chapter.photoImage || chapter.cardImage" class="world-chapter-media">
                <image v-if="chapter.photoImage" class="world-photo" :src="asset(chapter.photoImage)" mode="aspectFit" lazy-load />
                <image v-if="chapter.cardImage" class="world-photo" :src="asset(chapter.cardImage)" mode="aspectFit" lazy-load />
              </view>
              <view>
                <text class="wiki-heading" role="heading" aria-level="3">{{ chapter.title }}</text>
                <text class="tag tag-purple">{{ chapter.volume }} · {{ chapter.taskCount }} 项任务</text>
              </view>
              <text class="wiki-copy">{{ chapter.summary }}</text>
              <view v-if="chapter.questTitles.length">
                <text class="wiki-bold">章节任务</text>
                <view v-for="task in chapter.questTitles" :key="task.id">{{ task.title }}</view>
              </view>
            </view>
          </view>
        </view>
        <view id="islands" class="wiki-section wiki-stack">
          <view class="section-head">
            <h2 class="section-title">星海岛屿一览 <text class="portal-count-pill">{{ islands.length }} 座</text></h2>
            <WikiLink href="/starsea-travel/" class="today-block-link">查看星海地图与岛屿资源 →</WikiLink>
          </view>
          <section v-for="[region, rows] in islandRegions" :key="region" class="wiki-subsection">
            <h3 class="subsection-title"><text class="tag tag-blue">{{ region }}</text><text class="subsection-count">{{ rows.length }} 座岛屿</text></h3>
            <view class="grid grid-4">
            <view v-for="island in rows" :id="'island-' + island.id" :key="island.id" class="card island-mini-card">
              <image v-if="island.images[0]?.url" class="world-photo" :src="asset(island.images[0].url)" mode="aspectFit" lazy-load />
              <view>
                <text class="wiki-heading" role="heading" aria-level="3">{{ island.name }}</text>
                <text class="wiki-muted">{{ island.nameEn }}</text>
                <text v-if="island.theme" class="tag tag-green">{{ island.theme }}</text>
              </view>
              <button v-if="island.creatures.length" type="button" class="filter-quick-link"
                :aria-expanded="expandedIsland === island.id"
                @click="expandedIsland = expandedIsland === island.id ? undefined : island.id">可找鱼虫（{{ island.creatures.length }} 条）</button>
              <view v-if="expandedIsland === island.id" class="mat-list">
                <WikiLink v-for="creature in island.creatures" :key="creature.creatureId"
                  :href="creatureDetailUrl(creature.creatureId)" class="wiki-link">{{ creature.name }}</WikiLink>
              </view>
            </view>
            </view>
          </section>
        </view>
        <view id="activities" class="wiki-section wiki-stack">
          <text class="wiki-heading" role="heading" aria-level="2">奇季活动 {{ activities.length }} / {{ world.activities.length }}</text>
          <view class="grid grid-3">
            <view v-for="activity in activities" :id="'activity-' + activity.id" :key="activity.id" class="card wiki-stack">
              <text class="wiki-heading" role="heading" aria-level="3">{{ activity.name }}</text>
              <text class="wiki-copy">{{ activity.desc }}</text>
              <view v-if="activity.images.length" class="world-activity-media">
                <image v-for="image in activity.images" :key="image.url" class="world-photo" :src="asset(image.url)" mode="aspectFit" lazy-load />
              </view>
            </view>
          </view>
        </view>
        <view id="tv" class="wiki-section staples-drawer">
          <button class="staples-head" type="button" :aria-expanded="showShopping" @click="showShopping = !showShopping">
            电视购物 {{ tv.length }} / {{ world.tvShopping.length }} <text class="staples-toggle-hint">{{ showShopping ? "收起" : "展开" }} ▾</text>
          </button>
          <view v-if="showShopping" class="grid grid-2 staples-grid">
            <view v-for="channel in tv" :key="channel.channel" class="card tv-channel-card">
              <text class="wiki-heading" role="heading" aria-level="3">{{ channel.channel }}</text>
              <view v-for="item in channel.items" :id="item.target" :key="item.target" class="wiki-list-row">
                <image v-if="item.icon" class="wiki-thumb" :src="asset(item.icon)" mode="aspectFit" lazy-load />
                <text>{{ item.name }}</text>
              </view>
            </view>
          </view>
        </view>
      </template>
    </view>
    <!-- #endif -->
  </WikiShell>
</template>

<style scoped>
.world-photo { width: 100%; height: 160px; }
.world-chapter-media { display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); grid-auto-flow: column; gap: 8px; }
.world-activity-media { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.island-mini-card .world-photo { height: 110px; }
.tv-channel-card .wiki-list-row { padding: 3px 0; }
.tv-channel-card .wiki-thumb { width: 30px; height: 30px; }
</style>

<style scoped>
/* #ifdef H5 */
  .season-journal {
    display: grid;
    grid-template-columns: minmax(13rem, 1fr) minmax(0, 2fr);
    align-items: center;
    gap: clamp(1.25rem, 4vw, 3.5rem);
    padding: clamp(1rem, 3vw, 2.5rem);
    background: linear-gradient(125deg, var(--paper-soft), var(--paper-card));
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-paper);
  }
  .season-intro h2 { margin: 0; font-size: clamp(1.75rem, 3vw, 2.6rem); }
  .season-subtitle { margin: .25rem 0 1.25rem; color: var(--ink-2); font-size: 1.1rem; }
  .season-pass { border-top: 1px dashed var(--line-soft); padding-top: 1rem; }
  .season-pass p { margin: .35rem 0 0; color: var(--ink-2); }
  .chapter-album { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .75rem; }
  .chapter-print {
    display: grid;
    align-content: start;
    gap: .45rem;
    padding: .5rem;
    border-radius: var(--radius-md);
    background: var(--paper-card);
    box-shadow: var(--shadow-card);
    color: var(--ink);
    text-align: center;
    font-weight: 700;
  }
  .chapter-print:is(:hover, :focus-visible) { box-shadow: var(--shadow-hover); text-decoration: underline; }
  .chapter-print img { width: 100%; aspect-ratio: 2 / 1; object-fit: cover; border-radius: var(--radius-sm); }
  .season-chapter-card { scroll-margin-top: 5rem; }
  .world-details {
    margin-top: 10px;
  }
  .world-task-list {
    margin: 8px 0 2px;
    padding-left: 18px;
    display: grid;
    gap: 5px;
  }
  .world-task-link {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--ink);
    text-decoration: none;
    font-weight: 700;
  }
  .world-creature-list {
    margin-top: 8px;
  }
  @media (max-width: 820px) {
    .season-journal { grid-template-columns: 1fr; }
  }
  @media (max-width: 560px) {
    .chapter-album { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .5rem; }
  }

.world-navigation { margin-bottom: 18px; }
.world-chapter-grid { margin-top: 14px; }
.world-chapter-title { margin-top: 6px; }
/* #endif */
</style>
