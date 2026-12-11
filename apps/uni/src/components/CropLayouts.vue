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
const formulas = [["bountiful", "丰硕", "同种连片", "同类相邻培育"], ["exotic", "奇异", "异种混种", "不同作物相邻"], ["king", "梦幻果王", "同类四合一", "丰 + 奇 + 双普"]];
const mixed = [["rice", "稻", "水稻"], ["wheat", "麦", "小麦"], ["pepper", "椒", "辣椒"]];
const legend = [["n", "普", "同类普通"], ["f", "丰", "同类丰硕"], ["s", "奇", "同类奇异"], ["num", "n", "异类普通"], ["e", "", "空地"]];
let shownMethods = methods;
// #ifdef H5
shownMethods = methods.slice(1);
// #endif
</script>

<template>
  <!-- #ifdef H5 -->
  <header v-if="expanded" class="detail-sheet cultivation-title"><div class="section-title-group">
    <img class="official-star-bullet" :src="asset('official/star-brown.png')" alt="" /><h2 class="section-title">种植作物</h2>
    <span class="portal-count-pill">{{ methods.length }} 种排布</span>
  </div></header>
  <!-- #endif -->
  <section id="layouts" class="staples-drawer" :class="{ 'seeds-drawer layouts-drawer': !expanded }">
    <button v-if="!expanded" type="button" class="staples-head" :aria-expanded="open" @click="open = !open">
      <image class="official-star-bullet" :src="asset('official/star-brown.png')" mode="aspectFit" />
      <strong>种植排布攻略</strong><text class="portal-count-pill">{{ methods.length }} 种排布</text>
      <text class="staples-toggle-hint">{{ open ? '收起' : '展开' }} ▾</text>
    </button>
    <view v-if="open" class="layouts-body">
      <!-- #ifdef H5 -->
      <div class="layouts-overview">
        <div class="layouts-formulas" aria-label="培育核心口诀">
          <div v-for="[tone, label, title, hint] in formulas" :key="tone" class="formula-chip" :class="'is-' + tone">
            <span class="formula-badge">{{ label }}</span><strong class="formula-key">{{ title }}</strong><span class="formula-hint">{{ hint }}</span>
          </div>
        </div>
        <article id="all-exotic" class="demo-method is-exotic">
          <div class="demo-plot-stage"><div class="demo-grid" style="--cols:3" role="img" aria-label="水稻、小麦、辣椒按行列交错种植">
            <span v-for="(cell, i) in methods[0].rows.join('')" :key="i" class="demo-cell" :class="'is-' + cellClass[cell]">{{ labels[cell] }}</span>
          </div></div>
          <div class="demo-method-info">
            <header class="demo-method-head"><h3 class="demo-method-name">全奇异种植布局</h3><span class="demo-method-size">3×3</span></header>
            <div class="mixed-crop-legend" aria-label="作物图例"><span v-for="[tone, label, name] in mixed" :key="tone" class="demo-legend-item"><i class="demo-sw" :class="'is-' + tone">{{ label }}</i>{{ name }}</span></div>
            <p class="demo-method-desc">三种作物各种植 3 株，每行每列各有一株。把斜角也算作相邻，九格中的每一株周围都能找到另外两种作物。</p>
            <p class="demo-method-desc">例如，中心水稻周围有 3 株小麦、3 株辣椒和 2 株水稻。</p>
          </div>
        </article>
        <div class="demo-legend" aria-label="其他田格图例"><span class="demo-legend-label">图例</span>
          <span v-for="[tone, text, title] in legend" :key="tone" class="demo-legend-item"><i class="demo-sw" :class="'is-' + tone">{{ text }}</i>{{ title }}</span>
        </div>
      </div>
      <!-- #endif -->
      <view class="demo-methods">
        <article v-for="method in shownMethods" :key="method.name" class="demo-method" :class="'is-' + method.tone">
          <view class="demo-plot-stage">
            <view class="demo-grid" :class="{ 'is-compact': method.rows[0].length >= 5, 'is-mid': method.rows[0].length === 4 }" :style="{ '--cols': method.rows[0].length }" :aria-label="method.name + '田格'">
              <text v-for="(cell, index) in method.rows.join('')" :key="index" class="demo-cell"
                :class="'is-' + (cellClass[cell] ?? 'num')">{{ labels[cell] ?? cell }}</text>
            </view>
          </view>
          <view class="demo-method-info">
            <view class="demo-method-head"><text class="demo-method-cat">{{ method.category }}</text>
              <text class="demo-method-size">{{ method.rows[0].length }}×{{ method.rows.length }}</text></view>
            <strong class="demo-method-name">{{ method.name }}</strong>
            <p class="demo-method-desc">{{ method.desc.replace(/。$/, '') }}</p>
          </view>
        </article>
      </view>
      <view class="demo-tips"><strong class="demo-tips-badge">重要提示</strong>
        <view class="demo-tips-text">丰硕、奇异长出后<strong>不要采摘</strong>，用铲子挖起后移栽到一起。</view>
      </view>
    </view>
  </section>
</template>

<style scoped>
.staples-head { width: 100%; background: transparent; color: var(--ink); border: 0; text-align: left; }
/* #ifdef H5 */
.cultivation-title { padding: 6px clamp(10px, 2vw, 18px); margin-bottom: 10px; }
.cultivation-title .section-title-group { gap: 3px 7px; }
#all-exotic { scroll-margin-top: 84px; }
#all-exotic h3 { margin: 0; }
.mixed-crop-legend { display: flex; flex-wrap: wrap; gap: 5px 10px; font-size: 12px; color: var(--ink-2); }
#all-exotic .is-rice { background: var(--green-soft); color: var(--green-dark); }
#all-exotic .is-wheat { background: var(--yellow-soft); color: var(--ink); }
#all-exotic .is-pepper { background: var(--coral-soft); color: var(--coral-ink); }
/* #endif */
</style>
