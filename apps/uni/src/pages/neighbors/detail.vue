<script setup lang="ts">
// #ifdef H5
import ZoomPhoto from "../../components/ZoomPhoto.vue";
// #endif
import { computed, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { starseaIslandHref } from "../../../../../src/lib/starsea-travel";
import WikiLink from "../../components/WikiLink.vue";
import CollectButton from "../../components/CollectButton.vue";
// #ifdef H5
import NeighborGifts from "../../components/NeighborGifts.vue";
// #endif
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";
import { loadVersionedData } from "../../shared/data";
import { isCollected } from "../../shared/journal";
import { type Neighbor } from "../../shared/neighbors";
import { pageOptions } from "../../shared/routes";

const neighbor = ref<Neighbor>();
const status = ref<"loading" | "error" | "ready">("loading");
let npcId = 0;
const preferences = computed(() => [
  { label: "偏爱", items: neighbor.value!.prefs.like },
  { label: "反感", items: neighbor.value!.prefs.dislike },
]);
const progress = computed(() => neighbor.value!.affinity.filter((_, i) => isCollected("affinity", npcId + "-" + i)).length);
const story = ref(false);
// #ifdef H5
const rewardGroups = computed(() => Object.entries(Object.groupBy(neighbor.value?.rewards ?? [], reward => reward.kind)));
// #endif

function load() {
  status.value = "loading";
  loadVersionedData<Neighbor[]>("neighbors").then(entries => {
    neighbor.value = entries.find(entry => entry.npcId === npcId);
    status.value = "ready";
    if (neighbor.value) uni.setNavigationBarTitle({ title: neighbor.value.name + " · 友邻档案" });
  }, () => { status.value = "error"; });
}
onLoad(options => {
  const params = pageOptions(options);
  npcId = Number(params.id ?? params.npcId);
  load();
});
</script>

<template>
  <WikiShell active="/neighbors/">
    <view class="wiki-stack">
      <WikiLink v-if="!neighbor" class="wiki-link" href="/neighbors/">← 返回友邻档案</WikiLink>
      <text v-if="status === 'loading'" class="wiki-muted">正在读取友邻档案…</text>
      <view v-else-if="status === 'error'" class="wiki-row"><text>友邻档案加载失败</text><button class="wiki-button" @click="load">重试</button></view>
      <text v-else-if="!neighbor">未找到该友邻</text>
      <template v-else>
        <article class="detail-sheet neighbor-profile-sheet">
          <view class="neighbor-profile-hero">
            <view class="neighbor-avatar-frame is-lg">
              <!-- #ifdef H5 --><img v-if="neighbor.avatar" :src="asset(neighbor.avatar)" alt="" /><!-- #endif -->
              <!-- #ifndef H5 --><image v-if="neighbor.avatar" class="wiki-hero-image" :src="asset(neighbor.avatar)" mode="aspectFit" /><!-- #endif -->
              <text v-if="!neighbor.avatar" class="neighbor-avatar-fallback">{{ neighbor.name.slice(0, 1) }}</text>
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
              <!-- #ifdef H5 -->
              <details v-if="neighbor.quotes.length > 4" class="event-rules-details">
                <summary>展开全部 {{ neighbor.quotes.length }} 句收录台词</summary>
                <div class="neighbor-quotes-all"><span v-for="quote in neighbor.quotes.slice(4)" :key="quote" class="tag">{{ quote }}</span></div>
              </details>
              <!-- #endif -->
            </view>
          </view>
          <!-- #ifndef H5 -->
          <text v-for="(ability, index) in neighbor.specialAbilities" :key="index" class="wiki-copy">{{ ability.text }}</text>
          <view v-if="neighbor.stories.length">
            <button class="wiki-button" :aria-expanded="story" @click="story = !story">{{ story ? "收起故事" : "阅读友邻故事" }}</button>
            <view v-if="story" class="wiki-stack">
              <view v-for="(entry, index) in neighbor.stories" :key="index">
                <text class="wiki-heading">{{ entry.title }}</text><text class="wiki-copy">{{ entry.body }}</text>
              </view>
            </view>
          </view>
          <!-- #endif -->

        <section class="detail-section">
          <h3>送礼偏好速查</h3>
          <!-- #ifdef H5 -->
          <NeighborGifts :neighbor="neighbor" />
          <p v-if="neighbor.clientDetails?.gift_preference?.length" class="detail-text">偏爱礼物的亲密度点数参考小铭同学qaQ233整理的《三测友邻礼物偏好》。</p>
          <!-- #endif -->
          <!-- #ifndef H5 -->
          <view class="grid grid-2">
            <view v-for="group in preferences" :key="group.label" class="pref-panel">
              <view class="pref-panel-head"><text class="tag neighbor-pref-label">{{ group.label }}</text>{{ group.items.length }} 项</view>
              <view class="mat-list">
                <text v-if="!group.items.length" class="wiki-muted">暂无具名{{ group.label }}</text>
                <WikiLink v-for="gift in group.items" :key="gift.id" :href="gift.href" class="mat-pill">
                  <image v-if="gift.icon" :src="asset(gift.icon)" class="pill-icon" mode="aspectFit" lazy-load />
                  <text :class="{ 'wiki-link': gift.href }">{{ gift.name }}</text>
                </WikiLink>
              </view>
            </view>
          </view>
          <!-- #endif -->
        </section>

        <!-- #ifdef H5 -->
        <section v-if="rewardGroups.length" class="detail-section">
          <h3>可获得</h3>
          <div class="grid grid-3 reward-groups">
            <section v-for="[kind, rewards] in rewardGroups" :key="kind" class="pref-panel">
              <div class="pref-panel-head"><h4>{{ kind }}</h4><span>{{ rewards?.length }} 项</span></div>
              <ul class="reward-list"><li v-for="reward in rewards" :key="reward.itemId + reward.sourceText">
                <WikiLink :href="reward.href" class="mat-pill"><img v-if="reward.icon" class="pill-icon" :src="asset(reward.icon)" alt="" loading="lazy" />{{ reward.itemName }}</WikiLink>
                <p class="kv-label">{{ reward.sourceText }}</p>
              </li></ul>
            </section>
          </div>
        </section>
        <section v-if="neighbor.specialAbilities?.length || neighbor.foodCropComments?.length" class="detail-section">
          <h3>友邻玩法与生活评论</h3>
          <p v-for="(ability, index) in neighbor.specialAbilities?.filter(ability => ability.text)" :key="index" class="detail-text">{{ ability.text }}</p>
          <details v-if="neighbor.foodCropComments?.length" class="event-rules-details">
            <summary>查看作物与料理评论（{{ neighbor.foodCropComments.length }}）</summary>
            <blockquote v-for="(comment, index) in neighbor.foodCropComments.filter(comment => comment.text)" :key="index" class="storybook-quote is-compact">{{ comment.text }}</blockquote>
          </details>
        </section>
        <section class="detail-section">
          <h3>亲密度升级任务（{{ neighbor.affinity.length }}）</h3>
          <p v-if="!neighbor.affinity.length" class="detail-text">暂无收录任务。</p>
          <div v-else class="affinity-list">
            <div v-for="(task, index) in neighbor.affinity" :key="index" class="kv-item affinity-row">
              <div class="affinity-row-main"><span class="tag tag-gold">Lv.{{ task.tier }}</span>
                <div><div class="kv-val">{{ task.title }}</div><div class="kv-label">{{ [...new Set([task.cond, task.hint, task.done].filter(Boolean))].join(' · ') }}</div></div>
              </div>
              <CollectButton kind="affinity" :id="neighbor.npcId + '-' + index" />
            </div>
          </div>
        </section>
        <section class="detail-section">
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
        <section class="detail-section">
          <h3>友邻故事与插画（{{ neighbor.stories.length }}）</h3>
          <p v-if="!neighbor.stories.length" class="detail-text">暂无收录故事。</p>
          <div v-else class="accordion"><details v-for="(entry, index) in neighbor.stories" :key="index" class="accordion-item">
            <summary class="accordion-head"><span>{{ entry.title }}</span><span class="accordion-caret">▾</span></summary>
            <div class="accordion-body"><p class="wiki-prose">{{ entry.body }}</p></div>
          </details></div>
          <div v-if="neighbor.storyImages?.length" class="media-grid-2 neighbor-story-images">
            <div v-for="(image, index) in neighbor.storyImages" :key="image" class="media-card-img is-contain">
              <ZoomPhoto :path="image" :alt="neighbor.name + '故事插画 ' + (index + 1)" />
            </div>
          </div>
        </section>
        <!-- #endif -->
        <!-- #ifndef H5 -->
        <view class="detail-section wiki-stack">
          <h3>亲密度升级任务（{{ neighbor.affinity.length }}）</h3>
          <text v-if="!neighbor.affinity.length" class="wiki-muted">暂无收录任务</text>
          <view v-for="(task, index) in neighbor.affinity" :key="index" class="wiki-list-row">
            <text class="wiki-tag">Lv.{{ task.tier }}</text>
            <view class="wiki-grow">
              <text class="wiki-bold">{{ task.title || "亲密度升级" }}</text>
              <view class="wiki-muted">{{ [...new Set([task.cond, task.hint, task.done].filter(Boolean))].join(" · ") }}</view>
            </view>
            <CollectButton kind="affinity" :id="neighbor.npcId + '-' + index" label="完成" checked-label="✓ 已完成" />
          </view>
        </view>

        <view v-if="neighbor.rewards.length || neighbor.decor.length" class="detail-section wiki-stack">
          <h3>关联家具与奖励</h3>
          <WikiLink v-for="(reward, index) in neighbor.rewards" :key="index" :href="reward.href" class="related-mini-card">
            <image v-if="reward.icon" :src="asset(reward.icon)" class="wiki-thumb gift-icon" mode="aspectFit" lazy-load />
            <view class="wiki-grow">
              <text :class="{ 'wiki-link': reward.href }">{{ reward.itemName }}</text>
              <view class="wiki-muted">{{ reward.sourceText }}</view>
            </view>
            <text class="wiki-tag">{{ reward.kind }}</text>
          </WikiLink>
          <view v-for="order in neighbor.decor" :key="order.id" class="wiki-list-row">
            <view class="wiki-grow">
              <text class="wiki-bold">{{ order.title }}</text>
              <view class="wiki-muted">{{ order.request }}</view>
            </view>
            <text class="wiki-tag">{{ order.diff }}</text>
          </view>
        </view>
        <!-- #endif -->
        </article>
      </template>
    </view>
  </WikiShell>
</template>

<style scoped>
.gift-icon { width: 34px; height: 34px; }
/* #ifdef H5 */
.reward-groups { align-items: start; }
.reward-list { display: grid; gap: 1rem; list-style: none; padding: 0; }
.neighbor-story-images { margin-top: 14px; }
/* #endif */
</style>
