<script setup lang="ts">
import ZoomPhoto from "../../components/ZoomPhoto.vue";
import { computed, getCurrentInstance, ref } from "vue";
import { scrollToAnchor } from "../../shared/links";
import { onLoad } from "@dcloudio/uni-app";
import { starseaIslandHref } from "../../../../../src/lib/starsea-travel";
import WikiButton from "../../components/WikiButton.vue";
import WikiImage from "../../components/WikiImage.vue";
import NeighborLetters from './NeighborLetters.vue';
import { hasLetters, type Correspondent } from './letters';
import WikiLink from "../../components/WikiLink.vue";
import CollectButton from "../../components/CollectButton.vue";
import GiftDialog from "../../components/GiftDialog.vue";
import type { GiftSelection } from "../../shared/neighbors";
import NeighborGifts from "../../components/NeighborGifts.vue";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";
import { catalogError, loadVersionedData } from "../../shared/data";
import { type Neighbor } from "../../shared/neighbors";
import { pageOptions } from "../../shared/routes";

type Profile = Neighbor & Correspondent & { giftSource?: string };
const neighbor = ref<Profile>();
const owner = getCurrentInstance()?.proxy ?? undefined;
let anchor = '';
const lettersOpen = ref(false);
let letterQuery = '';
function jump(id: string) {
  anchor = id;
  if (id === 'letters') lettersOpen.value = true;
  else scrollToAnchor(id, owner);
}
function closeLetters() {
  lettersOpen.value = false;
  anchor = '';
  letterQuery = '';
}
const selection = ref<GiftSelection>();
const failed = ref("");
const status = ref<"loading" | "error" | "ready">("loading");
let npcId = 0;
const showQuotes = ref(false);
const showComments = ref(false);
const openStories = ref<boolean[]>([]);
const anyStoryOpen = computed(() => openStories.value.some(Boolean));
function toggleStories() {
  openStories.value = Array(neighbor.value?.stories.length ?? 0).fill(!anyStoryOpen.value);
}
const rewardGroups = computed(() => {
  const groups = new Map<string, Neighbor["rewards"]>();
  for (const reward of neighbor.value?.rewards ?? []) {
    const items = groups.get(reward.kind);
    if (items) items.push(reward);
    else groups.set(reward.kind, [reward]);
  }
  return Array.from(groups, ([kind, items]) => ({ kind, items }));
});
const abilities = computed(() => neighbor.value?.specialAbilities?.filter(item => item.text) ?? []);
const comments = computed(() => neighbor.value?.foodCropComments?.filter(item => item.text) ?? []);
const tasks = computed(() => neighbor.value?.affinity.map(task => ({
  tier: task.tier, title: task.title || "亲密度升级",
  description: [...new Set([task.cond, task.hint, task.done].filter(Boolean))].join(" · "),
})) ?? []);
const directory = computed(() => [
  { id: 'gifts', name: '送礼偏好', visible: true },
  { id: 'letters', name: '来信', visible: neighbor.value && hasLetters(neighbor.value) },
  { id: 'rewards', name: '可获得', visible: rewardGroups.value.length },
  { id: 'life', name: '玩法与评论', visible: abilities.value.length || comments.value.length },
  { id: 'affinity', name: '亲密度', visible: tasks.value.length },
  { id: 'decor', name: '家装委托', visible: neighbor.value?.decor.length },
  { id: 'stories', name: '故事与插画', visible: neighbor.value?.stories.length || neighbor.value?.storyImages?.length },
].filter(section => section.visible));
const taskLabels: { label?: string; checkedLabel?: string } = {};
// #ifdef MP-WEIXIN
taskLabels.label = "完成";
taskLabels.checkedLabel = "✓ 已完成";
// #endif

function load() {
  status.value = "loading";
  loadVersionedData<Neighbor[]>("neighbors").then(entries => {
    neighbor.value = entries.find(entry => entry.npcId === npcId);
    status.value = "ready";
    if (neighbor.value) {
      uni.setNavigationBarTitle({ title: neighbor.value.name + " · 友邻档案" });
      if (anchor && directory.value.some(section => section.id === anchor)) jump(anchor);
    }
  }, reason => { failed.value = catalogError(reason, "友邻档案加载失败"); status.value = "error"; });
}
onLoad(options => {
  const params = pageOptions(options);
  anchor = params.anchor ?? '';
  letterQuery = anchor === 'letters' ? params.q ?? '' : '';
  npcId = Number(params.id ?? params.npcId);
  load();
});

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

function shareOptions() {
  const entry = neighbor.value;
  const shareId = entry?.npcId ?? npcId;
  if (!Number.isSafeInteger(shareId) || shareId <= 0) return { path: "/pages/neighbors/index", title: "友邻档案" };
  const image = entry?.avatar;
  return {
    path: "/pages/neighbors/detail", title: entry ? entry.name + " · 友邻档案" : "友邻详情",
    query: { id: shareId, anchor: lettersOpen.value ? 'letters' : undefined }, imageUrl: image ? asset(image) : undefined,
  };
}
onShareAppMessage(() => shareCard(shareOptions()));
onShareTimeline(() => shareTimeline(shareOptions()));
// #endif
</script>

<template>
  <WikiShell active="/neighbors/">
    <view class="wiki-stack">
      <WikiLink v-if="!neighbor" class="wiki-link" href="/neighbors/">← 返回友邻档案</WikiLink>
      <text v-if="status === 'loading'" class="wiki-muted">正在读取友邻档案…</text>
      <view v-else-if="status === 'error'" class="wiki-row"><text>{{ failed }}</text><WikiButton type="button" class="wiki-button" @click="load">重试</WikiButton></view>
      <text v-else-if="!neighbor">未找到该友邻</text>
      <template v-else>
        <article class="detail-sheet neighbor-profile-sheet">
          <view class="neighbor-profile-hero">
            <view class="neighbor-avatar-frame is-lg">
              <WikiImage v-if="neighbor.avatar" class="neighbor-portrait" :src="asset(neighbor.avatar)" alt="" mode="aspectFit" />
              <text v-else class="neighbor-avatar-fallback">{{ neighbor.name.slice(0, 1) }}</text>
            </view>
            <view class="neighbor-profile-meta">
              <view class="detail-title-bar">
                <view class="neighbor-heading">
                  <view class="neighbor-name-row">
                    <h1 class="detail-entry-title">{{ neighbor.name }}</h1>
                    <text v-if="neighbor.birthday" class="card-tier-pill neighbor-birthday">生日 · {{ neighbor.birthday.month }}月{{ neighbor.birthday.day }}日</text>
                  </view>
                  <view class="neighbor-sub-tags"><text class="tag tag-xs neighbor-area">邂逅区域 · {{ neighbor.encounterArea }}</text></view>
                </view>
                <WikiLink class="tag tag-link" href="/neighbors/">← 返回友邻档案</WikiLink>
              </view>
              <view class="card-meta">
                <WikiLink v-if="neighbor.encounterIsland" :href="starseaIslandHref(neighbor.encounterIsland.id)" class="tag tag-link tag-blue">
                  初遇岛屿 · {{ neighbor.encounterIsland.name }}
                </WikiLink>
                <text class="tag tag-gold">亲密度任务 {{ neighbor.affinity.length }} 项</text>
                <text class="tag tag-blue">家装委托 {{ neighbor.decor.length }} 项</text>
                <text class="tag tag-purple">友邻故事 {{ neighbor.stories.length }} 篇</text>
                <text class="tag tag-green">经典台词 {{ neighbor.quotes.length }} 句</text>
              </view>
              <view v-if="neighbor.quotes.length" class="neighbor-quotes-strip">
                <blockquote v-for="quote in neighbor.quotes.slice(0, 4)" :key="quote" class="storybook-quote is-compact">“{{ quote }}”</blockquote>
              </view>
              <view v-if="neighbor.quotes.length > 4" class="event-rules-details">
                <WikiButton type="button" class="neighbor-toggle" :aria-expanded="showQuotes" @click="showQuotes = !showQuotes">
                  {{ showQuotes ? '收起' : '展开全部' }} {{ neighbor.quotes.length }} 句收录台词
                </WikiButton>
                <view v-if="showQuotes" class="neighbor-quotes-all"><text v-for="quote in neighbor.quotes.slice(4)" :key="quote" class="tag">{{ quote }}</text></view>
              </view>
            </view>
          </view>

          <nav class="events-anchor-pills" aria-label="友邻档案目录">
            <WikiLink v-for="section in directory" :key="section.id" inline class="events-anchor-pill" :href="'#' + section.id"
              :aria-haspopup="section.id === 'letters' ? 'dialog' : undefined" @follow="jump(section.id)">{{ section.name }}</WikiLink>
          </nav>
          <section id="gifts" class="detail-section">
            <h3>送礼偏好速查</h3>
            <NeighborGifts @select="selection = $event" :neighbor="neighbor" />
            <p v-if="neighbor.giftSource" class="detail-text">{{ neighbor.giftSource }}</p>
            <p v-else-if="neighbor.hasGiftPreference ?? neighbor.clientDetails?.gift_preference?.length" class="detail-text">偏爱礼物的亲密度点数参考小铭同学qaQ233整理的《三测友邻礼物偏好》。</p>
          </section>
          <section v-if="rewardGroups.length" id="rewards" class="detail-section">
            <h3>可获得</h3>
            <div class="grid grid-3 reward-groups">
              <section v-for="group in rewardGroups" :key="group.kind" class="pref-panel">
                <div class="pref-panel-head"><h4>{{ group.kind }}</h4><span>{{ group.items.length }} 项</span></div>
                <ul class="reward-list"><li v-for="reward in group.items" :key="reward.itemId + reward.sourceText">
                  <WikiLink :href="reward.href" class="mat-pill"><WikiImage v-if="reward.icon" loading="lazy" class="pill-icon" :src="asset(reward.icon)" alt="" mode="aspectFit" />{{ reward.itemName }}</WikiLink>
                  <p class="kv-label">{{ reward.sourceText }}</p>
                </li></ul>
              </section>
            </div>
          </section>
          <section v-if="abilities.length || comments.length" id="life" class="detail-section">
            <h3>友邻玩法与生活评论</h3>
            <p v-for="(ability, index) in abilities" :key="index" class="detail-text">{{ ability.text }}</p>
            <view v-if="comments.length" class="event-rules-details">
              <WikiButton type="button" class="neighbor-toggle" :aria-expanded="showComments" @click="showComments = !showComments">
                {{ showComments ? '收起' : '查看' }}作物与料理评论（{{ comments.length }}）
              </WikiButton>
              <view v-if="showComments">
                <blockquote v-for="(comment, index) in comments" :key="index" class="storybook-quote is-compact">{{ comment.text }}</blockquote>
              </view>
            </view>
          </section>
          <section id="affinity" class="detail-section">
            <h3>亲密度升级任务（{{ neighbor.affinity.length }}）</h3>
            <p v-if="!neighbor.affinity.length" class="detail-text">暂无收录任务。</p>
            <div v-else class="affinity-list">
              <div v-for="(task, index) in tasks" :key="index" class="kv-item affinity-row">
                <div class="affinity-row-main"><span class="tag tag-gold">Lv.{{ task.tier }}</span>
                  <div><div class="kv-val">{{ task.title }}</div><div class="kv-label">{{ task.description }}</div></div>
                </div>
                <CollectButton kind="affinity" :label="taskLabels.label" :checked-label="taskLabels.checkedLabel" :id="neighbor.npcId + '-' + index" />
              </div>
            </div>
          </section>
          <section id="decor" class="detail-section">
            <h3>家装委托（{{ neighbor.decor.length }}）</h3>
            <p v-if="!neighbor.decor.length" class="detail-text">暂无收录委托。</p>
            <div v-else class="decor-showcase">
              <div v-if="neighbor.decorImage" class="photo-frame-wrap"><ZoomPhoto image-class="wiki-plate" :path="neighbor.decorImage" :alt="neighbor.name + '的家装委托'" /></div>
              <div class="grid grid-2">
                <div v-for="order in neighbor.decor" :key="order.id" class="kv-item decor-card">
                  <div class="slot-card-head"><strong>{{ order.title }}</strong><span v-if="order.diff" class="tag tag-blue">{{ order.diff }}</span></div>
                  <p v-if="order.request" class="detail-text">{{ order.request }}</p>
                  <ol v-if="order.reqs?.length" class="decor-req-list"><li v-for="(rule, index) in order.reqs" :key="index">{{ rule.text }}</li></ol>
                  <p v-if="order.hint" class="kv-label">提示：{{ order.hint }}</p>
                </div>
              </div>
            </div>
          </section>
          <section id="stories" class="detail-section">
            <h3>友邻故事与插画（{{ neighbor.stories.length }}）</h3>
            <p v-if="!neighbor.stories.length" class="detail-text">暂无收录故事。</p>
            <view v-else class="accordion">
              <WikiButton type="button" class="neighbor-toggle" :aria-expanded="anyStoryOpen" @click="toggleStories">
                {{ anyStoryOpen ? '收起故事' : '阅读友邻故事' }}
              </WikiButton>
              <view v-for="(entry, index) in neighbor.stories" :key="index" class="accordion-item" :class="{ 'is-open': openStories[index] }">
                <WikiButton type="button" class="accordion-head" :aria-expanded="!!openStories[index]" @click="openStories[index] = !openStories[index]">
                  <text>{{ entry.title }}</text><text class="accordion-caret">▾</text>
                </WikiButton>
                <view v-if="openStories[index]" class="accordion-body"><p class="wiki-prose">{{ entry.body }}</p></view>
              </view>
            </view>
            <div v-if="neighbor.storyImages?.length" class="media-grid-2 neighbor-story-images">
              <div v-for="(image, index) in neighbor.storyImages" :key="image" class="media-card-img is-contain">
                <ZoomPhoto :path="image" :alt="neighbor.name + '故事插画 ' + (index + 1)" />
              </div>
            </div>
          </section>
        </article>
      </template>
    </view>
    <GiftDialog v-if="selection" :selection="selection" @close="selection = undefined" />
    <NeighborLetters v-if="neighbor && lettersOpen" :person="neighbor" :initial-query="letterQuery" @close="closeLetters" />
  </WikiShell>
</template>

<style scoped>
.detail-section { scroll-margin-top: 90px; }
</style>
