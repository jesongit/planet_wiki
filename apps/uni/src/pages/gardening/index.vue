<script setup lang="ts">
import WikiButton from "../../components/WikiButton.vue";
import WikiImage from "../../components/WikiImage.vue";
import { computed, ref } from "vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";
import { loadVersionedData } from "../../shared/data";
import { plainPlantText, wateringRows, type GardeningData } from "../../shared/gardening";

const garden = ref<GardeningData>();
const failed = ref(false);
const notesOpen = ref(false);
const watering = computed(() => garden.value ? wateringRows(garden.value.watering) : []);
const links = computed(() => [
  { href: "/gathering/all/", title: "野外采集大全", count: garden.value?.gathering.length, unit: "项", icon: "official/icon-tab-bag.png", desc: "木材、矿产、野草、野果、树木、灌木与海滩素材来源速查。" },
  { href: "/gardening/crops/", title: "种田", count: garden.value?.crops.length, unit: "作物", icon: garden.value?.crops[0]?.icon, desc: "农作物成熟周期、品质变异形态打卡。" },
  { href: "/gardening/chains/", title: "生长链", count: garden.value?.chains.length, unit: "条", icon: "official/deco-flower.png", desc: "种子 → 幼苗 → 成株完整生长阶段对照，支持类型筛选与关键词搜索。" },
  { href: "/gardening/flowers/", title: "养花", count: garden.value?.flowers.filter(flower => flower.source?.trim()).length, unit: "组", icon: "official/deco-flower.png", desc: "查花株图鉴、花田摆位和杂交路线，记录花色收集进度。" },
]);

loadVersionedData<GardeningData>("gardening").then(data => { garden.value = data; }, () => { failed.value = true; });

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

const shareOptions = { path: "/pages/gardening/index", title: "种植专题" };
onShareAppMessage(() => shareCard(shareOptions));
onShareTimeline(() => shareTimeline(shareOptions));
// #endif
</script>

<template>
  <WikiShell active="/gardening/">
      <h1 class="sr-only">采集与种植</h1>
      <view class="portal-grid portal-grid-compact">
        <WikiLink v-for="entry in links" :key="entry.href" :href="entry.href" class="portal-card portal-card-compact">
          <view class="portal-compact-head">
            <view class="portal-icon-box">
              <WikiImage v-if="entry.icon" class="portal-image" :src="asset(entry.icon)" alt="" mode="aspectFit" />
            </view>
            <view class="portal-compact-title">
              <h3>{{ entry.title }}</h3><text v-if="entry.count !== undefined" class="portal-count-pill">{{ entry.count }} {{ entry.unit }}</text>
            </view>
          </view>
          <p>{{ entry.desc }}</p>
        </WikiLink>
      </view>
      <view v-if="garden" class="staples-drawer guide-mobile-extra">
        <WikiButton type="button" class="staples-head" :aria-expanded="notesOpen" @click="notesOpen = !notesOpen">
          肥料、浇水档位与种植提示 <text class="staples-toggle-hint">{{ notesOpen ? "收起" : "展开" }} ▾</text>
        </WikiButton>
        <view v-if="notesOpen" class="layouts-body">
          <WikiLink href="/gardening/cultivation/#flower-routes" class="wiki-link">种植培育 →</WikiLink>
          <view class="detail-sheet wiki-stack">
            <text class="wiki-heading" role="heading" aria-level="2">肥料</text>
            <view v-for="fertilizer in garden.fertilizers" :key="fertilizer.itemId">
              <text class="wiki-bold">{{ fertilizer.name }}</text>
              <view>{{ plainPlantText(fertilizer.desc) }}</view>
            </view>
          </view>
          <view class="detail-sheet wiki-stack">
            <text class="wiki-heading" role="heading" aria-level="2">浇水档位</text>
            <text class="wiki-muted">数值来自游戏配置，{{ garden.watering.note }}。</text>
            <view v-for="row in watering" :key="row.value" class="wiki-row">
              <text class="wiki-bold">{{ row.value }}</text>
              <text v-if="row.visitorTier" class="wiki-tag">访客第 {{ row.visitorTier }} 档</text>
              <text v-if="row.neighborTier" class="wiki-tag">友邻第 {{ row.neighborTier }} 档</text>
            </view>
          </view>
          <view class="detail-sheet wiki-stack">
            <text class="wiki-heading" role="heading" aria-level="2">种植提示</text>
            <view v-for="(tip, index) in garden.tips" :key="index">
              <text class="wiki-bold">{{ tip.topic }}</text>
              <view class="wiki-copy">{{ plainPlantText(tip.text) }}</view>
            </view>
          </view>
        </view>
      </view>
      <text v-else role="status">{{ failed ? "种植数据加载失败" : "正在读取种植数据…" }}</text>
  </WikiShell>
</template>

<style scoped>
.portal-image { width: 100%; height: 100%; }
</style>
