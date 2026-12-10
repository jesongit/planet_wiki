<script setup lang="ts">
import { ref } from "vue";
import { asset } from "../shared/assets";

const props = defineProps<{ expanded?: boolean }>();
const open = ref(Boolean(props.expanded));
const labels: Record<string, string> = { n: "普", f: "丰", s: "奇", e: "", r: "稻", w: "麦", p: "椒" };
const methods = [
  { name: "全奇异种植布局", category: "全体奇异", tone: "exotic", desc: "三种作物各 3 株，斜角也算相邻。示例用水稻、小麦和辣椒。", rows: ["rwp", "prw", "wpr"] },
  { name: "定向丰硕", category: "丰硕", tone: "bountiful", desc: "同种 3×3 连片种植，稳定培育丰硕株。", rows: ["nnn", "nnn", "nnn"] },
  { name: "四格混种", category: "全体奇异", tone: "exotic", desc: "4 种作物按 2×2 循环混种，全场可出奇异。", rows: ["n1n1", "2323", "n1n1", "2323"] },
  { name: "常规混种", category: "定向奇异", tone: "exotic", desc: "中心种目标作物，四周 8 格各放不同作物。", rows: ["123", "8n4", "765"] },
  { name: "基础种法", category: "梦幻果王", tone: "king", desc: "2×2 同类「丰奇普普」组合，四周留空隔开。", rows: ["fsefs", "nnenn", "eeeee", "fsefs", "nnenn"] },
  { name: "六格增强", category: "梦幻果王", tone: "king", desc: "两列普通配一列丰奇交替，侧边留空扩产。", rows: ["nnse", "nnfe", "nnse", "nnfe"] },
  { name: "终极铺满", category: "梦幻果王", tone: "king", desc: "普通列与丰奇列无缝交替，最大化果王产出。", rows: ["nsns", "nfnf", "nsns", "nfnf"] },
];
const cellClass: Record<string, string> = { r: "rice", w: "wheat", p: "pepper", n: "n", f: "f", s: "s", e: "e" };
</script>

<template>
  <section id="layouts" class="staples-drawer seeds-drawer layouts-drawer">
    <button type="button" class="staples-head" :aria-expanded="open" @click="open = !open">
      <image class="official-star-bullet" :src="asset('official/star-brown.png')" mode="aspectFit" />
      <strong>种植排布攻略</strong><text class="portal-count-pill">{{ methods.length }} 种排布</text>
      <text class="staples-toggle-hint">{{ open ? '收起' : '展开' }} ▾</text>
    </button>
    <view v-if="open" class="layouts-body">
      <view class="demo-methods">
        <article v-for="method in methods" :key="method.name" class="demo-method" :class="'is-' + method.tone">
          <view class="demo-plot-stage">
            <view class="demo-grid is-compact" :style="{ '--cols': method.rows[0].length }" :aria-label="method.name + '田格'">
              <text v-for="(cell, index) in method.rows.join('')" :key="index" class="demo-cell"
                :class="'is-' + (cellClass[cell] ?? 'num')">{{ labels[cell] ?? cell }}</text>
            </view>
          </view>
          <view class="demo-method-info">
            <view class="demo-method-head"><text class="demo-method-cat">{{ method.category }}</text>
              <text class="demo-method-size">{{ method.rows[0].length }}×{{ method.rows.length }}</text></view>
            <strong class="demo-method-name">{{ method.name }}</strong>
            <text class="demo-method-desc">{{ method.desc }}</text>
          </view>
        </article>
      </view>
      <view class="demo-tips"><strong class="demo-tips-badge">种植提示</strong>
        <text class="demo-tips-text">丰硕、奇异长出后先留株，用铲子挖起后移栽到一起。</text>
      </view>
    </view>
  </section>
</template>

<style scoped>
.staples-head { width: 100%; background: transparent; color: var(--ink); border: 0; text-align: left; }
</style>
