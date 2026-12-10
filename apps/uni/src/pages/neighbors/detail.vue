<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import WikiLink from "../../components/WikiLink.vue";
import CollectButton from "../../components/CollectButton.vue";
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
              <image v-if="neighbor.avatar" class="wiki-hero-image" :src="asset(neighbor.avatar)" mode="aspectFit" />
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
                <WikiLink v-if="neighbor.encounterIsland" :href="'/starsea-travel/#island-' + neighbor.encounterIsland.id" class="tag tag-link tag-blue">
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
            </view>
          </view>
          <text v-for="(ability, index) in neighbor.specialAbilities" :key="index" class="wiki-copy">{{ ability.text }}</text>
          <view v-if="neighbor.stories.length">
            <button class="wiki-button" :aria-expanded="story" @click="story = !story">{{ story ? "收起故事" : "阅读友邻故事" }}</button>
            <view v-if="story" class="wiki-stack">
              <view v-for="(entry, index) in neighbor.stories" :key="index">
                <text class="wiki-heading">{{ entry.title }}</text><text class="wiki-copy">{{ entry.body }}</text>
              </view>
            </view>
          </view>

        <section class="detail-section">
          <h3>送礼偏好速查</h3>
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
        </section>

        <view class="detail-section wiki-stack">
          <view class="section-head"><h2 class="section-title">亲密度任务 {{ progress }} / {{ neighbor.affinity.length }}</h2></view>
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
          <view class="section-head"><h2 class="section-title">关联家具与奖励</h2></view>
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
        </article>
      </template>
    </view>
  </WikiShell>
</template>

<style scoped>
.gift-icon { width: 34px; height: 34px; }
</style>
