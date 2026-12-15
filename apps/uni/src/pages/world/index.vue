<script setup lang="ts">
import { useCatalogBatch } from "../../shared/catalog-batch";
import WikiButton from "../../components/WikiButton.vue";
import WikiImage from "../../components/WikiImage.vue";
import WikiDisclosure from "../../components/WikiDisclosure.vue";
import ZoomPhoto from "../../components/ZoomPhoto.vue";
import { computed, getCurrentInstance, ref, shallowRef } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import CatalogCard from "../../components/CatalogCard.vue";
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
    souvenirs?: { season: string; currency: { name: string }; totalCost: number };
    volumes: { id: number; name: string; summary: string; nameEn: string; summaryEn: string }[];
    chapters: {
      id: number; title: string; titleEn: string; summary: string; volume: string; taskCount: number;
      souvenir?: { npcId: number; name: string; totalCost: number; levelCount: number };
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

const owner = getCurrentInstance()?.proxy ?? undefined;
const world = shallowRef<World>();
const failed = ref(false);
const keyword = ref("");
const terms = computed(() => searchTerms(keyword.value));
const chapters = computed(() => world.value?.season.chapters.filter(chapter => !terms.value.length || matchesTerms(terms.value,
  world.value?.season.name, chapter.title, chapter.titleEn, chapter.summary, chapter.volume, chapter.id,
  ...chapter.questTitles.map(task => task.title))) ?? []);
const volumes = computed(() => world.value?.season.volumes.filter(volume =>
  chapters.value.some(chapter => chapter.volume === volume.name) ||
  matchesTerms(terms.value, volume.name, volume.nameEn, volume.summary, volume.summaryEn)) ?? []);
const islands = computed(() => world.value?.islands.filter(island => !terms.value.length || matchesTerms(terms.value,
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
  afterRender(() => scrollToAnchor(id, owner));
}

const showShopping = ref(false);
const star = asset("official/star-brown.png");
const chapterImages = (chapter: World["season"]["chapters"][number]) =>
  [chapter.cardImage, chapter.photoImage].filter((path): path is string => Boolean(path));
const regions = computed(() => {
  const groups = new Map<string, typeof islands.value>();
  for (const island of islands.value) {
    if (!groups.has(island.region)) groups.set(island.region, []);
    groups.get(island.region)!.push(island);
  }
  return [...groups];
});

// 多个区块共享同一批次，按页面顺序补齐，避免每个分区分别渲染一屏。
const { rendered, afterRender } = useCatalogBatch("world", () => [
  ...volumes.value, ...chapters.value, ...regions.value.flatMap(([, rows]) => rows), ...activities.value,
  ...(showShopping.value ? tv.value.flatMap(channel => channel.items) : []),
], [keyword]);
const sections = computed(() => {
  let remaining = rendered.value.length;
  function take<T>(rows: T[]) {
    const count = Math.min(remaining, rows.length);
    remaining -= count;
    return count === rows.length ? rows : rows.slice(0, count);
  }
  return {
    volumes: take(volumes.value), chapters: take(chapters.value),
    regions: regions.value.map(([region, rows]) => ({ region, total: rows.length, rows: take(rows) })).filter(group => group.rows.length),
    activities: take(activities.value),
    channels: showShopping.value ? tv.value.map(group => ({ ...group, items: take(group.items) })).filter(group => group.items.length) : [],
  };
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
    afterRender(() => scrollToAnchor(target, owner));
  }, () => { failed.value = true; });
});

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

function shareOptions() {
  return {
    path: "/pages/world/index", title: "星海奇季",
    query: { anchor: showShopping.value ? "tv" : undefined },
  };
}
onShareAppMessage(() => shareCard(shareOptions()));
onShareTimeline(() => shareTimeline(shareOptions()));
// #endif
</script>

<template>
  <WikiShell active="/world/">
    <h1 class="sr-only">星海奇季</h1>
    <input v-model="keyword" class="wiki-input world-search" placeholder="搜索章节、任务、岛屿、活动或电视商品" aria-label="搜索星海奇季" />
    <p v-if="!world" role="status">{{ failed ? '星海奇季加载失败' : '正在读取星海奇季…' }}</p>
    <template v-else>
      <nav class="events-anchor-pills world-navigation" aria-label="星海奇季栏目">
        <WikiLink inline class="events-anchor-pill" href="#season" @follow="jump('season')">❄️ 奇季 ({{ chapters.length }} 章)</WikiLink>
        <WikiLink inline class="events-anchor-pill" href="#islands" @follow="jump('islands')">⛵ 星海岛屿 ({{ islands.length }})</WikiLink>
        <WikiLink inline class="events-anchor-pill" href="#activities" @follow="jump('activities')">🎪 奇季活动 ({{ activities.length }})</WikiLink>
        <WikiLink class="events-anchor-pill" href="/loomix-shopping/">📺 络米购物</WikiLink>
        <WikiLink class="events-anchor-pill world-tv-link" href="#tv" inline @follow="showShopping = true; jump('tv')">电视购物</WikiLink>
      </nav>
      <section id="season" class="wiki-section">
        <header class="season-journal">
          <div class="season-intro"><h2>{{ world.season.name }}</h2><p class="season-subtitle">{{ world.season.subtitle }}</p>
            <div class="season-pass"><strong>{{ world.season.passName }}</strong><p>{{ world.season.passDesc }}</p></div>
            <WikiLink class="today-block-link" href="/guides/souvenirs/"><template v-if="world.season.souvenirs">纪念礼合计 {{ world.season.souvenirs.totalCost }} {{ world.season.souvenirs.currency.name }} · 算剩余</template><template v-else>沐雪季纪念礼</template></WikiLink>
            <text class="world-count wiki-muted">{{ chapters.length }} / {{ world.season.chapters.length }} 章 · {{ volumes.length }} / {{ world.season.volumes.length }} 卷</text>
          </div>
          <nav class="chapter-album" aria-label="跳转到奇季章节">
            <WikiLink inline v-for="chapter in chapters" :key="chapter.id" :href="'#chapter-' + chapter.id" class="chapter-print"
              @follow="jump('chapter-' + chapter.id)">
              <WikiImage v-if="chapter.photoImage || chapter.cardImage" :src="asset(chapter.photoImage || chapter.cardImage || '')" alt="" mode="aspectFill" loading="lazy" class="chapter-image" />
              <span>{{ chapter.title }}</span>
            </WikiLink>
          </nav>
        </header>
        <div v-if="volumes.length" class="grid grid-2 world-chapter-grid">
          <CatalogCard v-for="volume in sections.volumes" :key="volume.id" :name="volume.name"><p class="detail-text wiki-prose">{{ volume.summary }}</p></CatalogCard>
        </div>
        <div class="grid grid-2 world-chapter-grid">
          <article v-for="chapter in sections.chapters" :id="'chapter-' + chapter.id" :key="chapter.id" class="card season-chapter-card">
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
            <WikiLink v-if="chapter.souvenir && world.season.souvenirs" class="today-block-link" :href="'/guides/souvenirs/?id=' + chapter.souvenir.npcId">{{ chapter.souvenir.name }}纪念礼 · {{ chapter.souvenir.levelCount }} 档共 {{ chapter.souvenir.totalCost }} {{ world.season.souvenirs.currency.name }}</WikiLink>
            <WikiDisclosure v-if="chapter.questTitles.length" :label="'章节任务（' + chapter.questTitles.length + ' 项）'">
              <ol class="world-task-list"><li v-for="task in chapter.questTitles" :key="task.id"><span class="world-task-link">{{ task.title }}</span></li></ol>
            </WikiDisclosure>
          </article>
        </div>
      </section>
      <section id="islands" class="wiki-section">
        <div class="section-head"><div class="section-title-group"><WikiImage class="official-star-bullet" :src="star" alt="" />
          <h2 class="section-title">星海岛屿一览</h2><span class="portal-count-pill">{{ islands.length }} 座</span></div>
          <WikiLink href="/starsea-travel/" class="today-block-link">查看星海地图与岛屿资源 →</WikiLink>
        </div>
        <section v-for="{ region, rows, total } in sections.regions" :key="region" class="wiki-subsection">
          <h3 class="subsection-title"><span class="tag tag-blue">{{ region }}</span><span class="subsection-count">{{ total }} 座岛屿</span></h3>
          <div class="grid grid-4">
            <CatalogCard v-for="island in rows" :id="'island-' + island.id" :key="island.id" :name="island.name" :sub="island.nameEn"
              :cover="island.images?.[0]?.url" class="island-mini-card">
              <template #head-right><span v-if="island.themeRaw || island.theme" class="tag tag-green">{{ island.themeRaw || island.theme }}</span></template>
              <WikiDisclosure v-if="island.creatures.length" :label="'可找鱼虫（' + island.creatures.length + ' 条）'">
                <div class="mat-list world-creature-list">
                  <WikiLink v-for="creature in island.creatures" :key="creature.creatureId" :href="creatureDetailUrl(creature.creatureId)" class="mat-pill">
                    <WikiImage loading="lazy" v-if="creature.icon" class="pill-icon" :src="asset(creature.icon)" alt="" />{{ creature.name }}
                  </WikiLink>
                </div>
              </WikiDisclosure>
            </CatalogCard>
          </div>
        </section>
      </section>
      <section id="activities" class="wiki-section">
        <div class="section-head"><div class="section-title-group"><WikiImage class="official-star-bullet" :src="star" alt="" />
          <h2 class="section-title">奇季游戏内活动</h2><span class="portal-count-pill">{{ activities.length }} 项</span></div>
        </div>
        <div class="grid grid-3">
          <CatalogCard v-for="activity in sections.activities" :id="'activity-' + activity.id" :key="activity.id" :name="activity.name">
            <div v-if="activity.images.length" class="media-grid-2">
              <div v-for="image in activity.images" :key="image.url" class="media-card-img is-contain">
                <ZoomPhoto :path="image.url" :alt="activity.name + ' 配图'" />
              </div>
            </div>
            <p class="detail-text wiki-prose">{{ activity.desc || '暂无详细说明' }}</p>
          </CatalogCard>
        </div>
      </section>
      <view id="tv" class="wiki-section staples-drawer world-tv">
        <WikiButton class="staples-head" type="button" :aria-expanded="showShopping" @click="showShopping = !showShopping">
          电视购物 {{ tv.length }} / {{ world.tvShopping.length }} <text class="staples-toggle-hint">{{ showShopping ? "收起" : "展开" }} ▾</text>
        </WikiButton>
        <view v-if="showShopping" class="grid grid-2 staples-grid">
          <view v-for="channel in sections.channels" :key="channel.channel" class="card tv-channel-card">
            <text class="wiki-heading" role="heading" aria-level="3">{{ channel.channel }}</text>
            <view v-for="item in channel.items" :id="item.target" :key="item.target" class="wiki-list-row">
              <WikiImage loading="lazy" v-if="item.icon" class="wiki-thumb" :src="asset(item.icon)" mode="aspectFit" />
              <text>{{ item.name }}</text>
            </view>
          </view>
        </view>
      </view>
    </template>
  </WikiShell>
</template>

<style scoped>
.tv-channel-card .wiki-list-row { padding: 3px 0; }
.tv-channel-card .wiki-thumb { width: 30px; height: 30px; }
.world-search { margin-bottom: 12px; }
/* #ifdef H5 */
.world-search, .world-count, .world-navigation .world-tv-link, .wiki-section.world-tv { display: none; }
/* #endif */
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
  .chapter-print .chapter-image { width: 100%; aspect-ratio: 2 / 1; object-fit: cover; border-radius: var(--radius-sm); }
  /* #ifndef H5 */
  .chapter-print .chapter-image { height: 76px; }
  .world-creature-list .pill-icon { width: 22px; height: 22px; }
  /* 手机每行只有一个频道，频道内的商品并排展示。 */
  @media (max-width: 560px) {
    .world-tv .tv-channel-card { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px 8px; padding: 10px; }
    .tv-channel-card .wiki-heading { grid-column: 1 / -1; }
    .tv-channel-card .wiki-list-row { min-width: 0; word-break: break-all; }
  }
  /* #endif */
  .season-chapter-card { scroll-margin-top: 5rem; }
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
</style>
