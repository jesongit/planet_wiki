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
const intro = computed(() => neighbor.value!.quotes[0]
  ? "「" + neighbor.value!.quotes[0] + "」"
  : neighbor.value!.stories[0]?.body.split("\n\n")[0]);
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
      <WikiLink class="wiki-link" href="/neighbors/">← 返回友邻档案</WikiLink>
      <text v-if="status === 'loading'" class="wiki-muted">正在读取友邻档案…</text>
      <view v-else-if="status === 'error'" class="wiki-row"><text>友邻档案加载失败</text><button class="wiki-button" @click="load">重试</button></view>
      <text v-else-if="!neighbor">未找到该友邻</text>
      <template v-else>
        <view class="detail-sheet detail-hero-sheet wiki-stack">
          <view class="detail-hero-grid">
            <view class="detail-hero-media"><view class="thumb-box thumb-xl"><image v-if="neighbor.avatar" class="wiki-hero-image" :src="asset(neighbor.avatar)" mode="aspectFit" /></view></view>
            <view class="detail-hero-info">
              <view class="detail-title-bar"><text class="detail-entry-title wiki-title" role="heading" aria-level="1">{{ neighbor.name }}</text></view>
              <text v-if="neighbor.en" class="wiki-muted">{{ neighbor.en }}</text>
              <view v-if="intro" class="storybook-quote">{{ intro }}</view>
              <view class="kv-grid">
                <text class="kv-item">亲密度任务 {{ neighbor.affinity.length }} 项</text>
                <text class="kv-item">家装委托 {{ neighbor.decor.length }} 项</text>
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
        </view>

        <view class="detail-sheet detail-section wiki-stack">
          <view class="section-head"><h2 class="section-title">礼物偏好</h2></view>
          <view class="related-chip-grid">
            <view v-for="group in preferences" :key="group.label">
              <text class="wiki-bold">{{ group.label }}</text>
              <text v-if="!group.items.length" class="wiki-muted"> · 暂无记录</text>
              <WikiLink v-for="gift in group.items" :key="gift.id" :href="gift.href" class="related-mini-card">
                <image v-if="gift.icon" :src="asset(gift.icon)" class="wiki-thumb gift-icon" mode="aspectFit" lazy-load />
                <text :class="{ 'wiki-link': gift.href }">{{ gift.name }}</text>
              </WikiLink>
            </view>
          </view>
        </view>

        <view class="detail-sheet detail-section wiki-stack">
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

        <view v-if="neighbor.rewards.length || neighbor.decor.length" class="detail-sheet detail-section wiki-stack">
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
      </template>
    </view>
  </WikiShell>
</template>

<style scoped>
.gift-icon { width: 34px; height: 34px; }
</style>
