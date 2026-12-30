<script setup lang="ts">
import { useCatalogBatch } from "../../shared/catalog-batch";
import WikiButton from "../../components/WikiButton.vue";
import WikiImage from "../../components/WikiImage.vue";
import { computed, ref, shallowRef } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import CatalogCard from "../../components/CatalogCard.vue";
import CropLayouts from "../../components/CropLayouts.vue";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";
import { catalogError, loadVersionedData } from "./data";
import { flowerGrowingGuide, flowerName, type Flower, type GardeningData } from "../../shared/gardening";
import { withPetuniaRoutes } from "../../../../../src/lib/flower-routes";
import { pageOptions } from "../../shared/routes";
import { scrollToAnchor } from "../../shared/links";
import { matchesTerms, searchTerms } from "../../shared/search";

const tab = ref("crops");
const species = ref("");
const keyword = ref("");
type Route = { goal: Flower; steps: Flower[][] };
const routes = shallowRef<{ species: string; routes: Route[] }[]>([]);
const plots = [
  { title: "同色杂交", desc: "同色亲本按棋盘格错开，余下的格子留给可能长出的新株。", rows: ["红空红空红", "空红空红空", "红空红空红", "空红空红空", "红空红空红"] },
  { title: "异色杂交", desc: "按配方选两种花色。图中白花定点摆放，紫花穿插，留出四个空位。", rows: ["白紫白紫白", "紫空紫空紫", "白紫白紫白", "紫空紫空紫", "白紫白紫白"] },
];
const plotTones: Record<string, string> = { 红: "red", 白: "white", 紫: "purple", 空: "empty" };
const status = ref<"idle" | "loading" | "ready" | "failed">("idle");
let flowerAnchor = "";
const visible = computed(() => {
  const terms = searchTerms(keyword.value);
  return routes.value.filter(group => !species.value || group.species === species.value).flatMap(group => group.routes)
    .filter(route => !terms.length || matchesTerms(terms, flowerName(route.goal), route.goal.plantId,
      ...route.steps.flatMap(step => step.map(flowerName))));
});
const star = asset("official/star-brown.png");
const tips = [
  ["bountiful", "亲本", "按配方选花", "用同品种花株，同色配方也要两株"],
  ["exotic", "浇水", "次日查看空位", "每天给亲本浇水，也可请友邻助浇"],
  ["king", "留种", "保留新花色", "留几株作下一轮亲本，稀有花可少采摘"],
];
const { rendered, afterRender } = useCatalogBatch("cultivation",
  () => tab.value === "flowers" ? visible.value : [], [tab, keyword, species]);
function buildTree(route: Route) {
  const byId = new Map(route.steps.map(step => [step[2].plantId, step]));
  const nodes: { flower: Flower; column: number; depth: number; kind: string }[] = [];
  const joins: { left: number; right: number; depth: number }[] = [];
  const ancestors = new Set<number>();
  let columns = 0;
  let levels = 0;
  function place(flower: Flower, depth: number): number {
    levels = Math.max(depth, levels);
    const step = ancestors.has(flower.plantId) ? undefined : byId.get(flower.plantId);
    if (!step) {
      const column = columns++ + .5;
      nodes.push({ flower, column, depth, kind: "parent" });
      return column;
    }
    ancestors.add(flower.plantId);
    const left = place(step[0], depth + 1);
    const right = place(step[1], depth + 1);
    ancestors.delete(flower.plantId);
    const column = (left + right) / 2;
    joins.push({ left, right, depth: depth + 1 });
    nodes.push({ flower, column, depth, kind: depth ? "hybrid" : "goal" });
    return column;
  }
  place(route.goal, 0);
  return { ...route, nodes, joins, columns, levels,
    label: route.steps.map(([a, b, goal]) => `${a.color}与${b.color}可培育出${goal.color}`).join("。") };
}
const cache = new WeakMap<Route, ReturnType<typeof buildTree>>();
const trees = computed(() => rendered.value.map(route => {
  if (!cache.has(route)) cache.set(route, buildTree(route));
  return cache.get(route)!;
}));
async function loadFlowers() {
  if (status.value === "loading" || status.value === "ready") return;
  status.value = "loading";
  try {
    const groups = await loadVersionedData<typeof routes.value>("cultivation");
    routes.value = await withPetuniaRoutes(groups, () => loadVersionedData<GardeningData>("gardening"));
  } catch (error) {
    if (tab.value === "flowers") catalogError(error, "杂交路线加载失败");
    status.value = "failed";
    return;
  }
  status.value = "ready";
  const anchor = flowerAnchor;
  if (!anchor || tab.value !== "flowers") return;
  if (routes.value.some(group => group.species === anchor)) species.value = anchor;
  afterRender(() => {
    if (flowerAnchor === anchor) scrollToAnchor(anchor);
  });
}
function switchTab(value: string) {
  if (tab.value !== value) flowerAnchor = "";
  tab.value = value;
  if (value === "flowers") void loadFlowers();
  // #ifdef H5
  history.replaceState(history.state, "", "#" + value);
  // #endif
}
onLoad(options => {
  const { anchor } = pageOptions(options);
  if (!anchor) return;
  if (["crops", "all-exotic", "layouts"].includes(anchor)) {
    scrollToAnchor(anchor);
    return;
  }
  tab.value = "flowers";
  flowerAnchor = anchor === "flowers" || anchor === "flower-routes" ? "" : anchor;
  void loadFlowers();
});

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

function shareOptions() {
  return {
    path: "/pages/gardening/cultivation", title: "种植培育",
    query: { anchor: tab.value === "flowers" ? "flowers" : undefined },
  };
}
onShareAppMessage(() => shareCard(shareOptions()));
onShareTimeline(() => shareTimeline(shareOptions()));
// #endif
</script>

<template>
  <WikiShell active="/gardening/cultivation/">
    <h1 class="sr-only">种植培育</h1>
    <div class="cultivation-switcher"><div class="guide-switcher" role="group" aria-label="培育指南">
      <WikiButton v-for="[key, label] in [['crops', '种植培育'], ['flowers', '杂交路线']]" :key="key" type="button"
        class="guide-switcher-tab" :class="{ 'is-selected': tab === key }" :aria-pressed="tab === key" @click="switchTab(key)">{{ label }}</WikiButton>
    </div></div>
    <section v-if="tab === 'crops'" id="crops" class="cultivation-section">
      <CropLayouts expanded />
      <section id="layouts" class="staples-drawer layouts-drawer flower-guide">
        <header class="staples-head"><WikiImage class="official-star-bullet" :src="star" alt="" /><h2 class="flower-title">培育花卉</h2></header>
        <div class="layouts-body">
          <div class="layouts-overview">
            <div class="layouts-formulas" aria-label="种植要点">
              <div v-for="[tone, label, title, text] in tips" :key="tone" class="formula-chip" :class="'is-' + tone">
                <span class="formula-badge">{{ label }}</span><strong class="formula-key">{{ title }}</strong><span class="formula-hint">{{ text }}</span>
              </div>
            </div>
            <div class="demo-legend" aria-label="花田图例">
              <span class="demo-legend-label">图例</span>
              <span class="demo-legend-item"><i v-for="color in ['红', '白', '紫']" :key="color" class="demo-sw" :class="'is-' + plotTones[color]">{{ color }}</i>现有亲本</span>
              <span class="demo-legend-item"><i class="demo-sw is-empty">·</i>预留空地</span>
            </div>
          </div>
          <div class="demo-methods flower-methods">
            <article v-for="plot in plots" :key="plot.title" class="demo-method is-exotic">
              <div class="demo-method-info"><header class="demo-method-head"><h3 class="demo-method-name">{{ plot.title }}</h3><span class="demo-method-size">5×5</span></header>
                <p class="demo-method-desc">{{ plot.desc }}</p></div>
              <div class="demo-plot-stage"><div class="demo-grid" style="--cols:5" role="img" :aria-label="plot.title + '摆位'">
                <span v-for="(cell, index) in plot.rows.join('')" :key="index" class="demo-cell" :class="'is-' + plotTones[cell]">{{ cell === '空' ? '·' : cell }}</span>
              </div></div>
            </article>
          </div>
          <div class="demo-tips"><span class="demo-tips-badge">培育提示</span><p class="demo-tips-text">摆位为示意，实际有效邻接范围待实测。可先用一对指定亲本试种，再扩大花田。</p></div>
          <view class="route-notes"><view v-for="tip in flowerGrowingGuide" :key="tip">{{ tip }}</view></view>
        </div>
      </section>
    </section>
    <section v-else id="flowers" class="cultivation-section">
      <header class="detail-sheet cultivation-title"><div class="section-title-group">
        <WikiImage class="official-star-bullet" :src="star" alt="" /><h2 class="section-title">杂交路线</h2>
        <span v-if="status === 'ready'" class="portal-count-pill">{{ routes.length }} 种花卉 · {{ routes.reduce((sum, group) => sum + group.routes.length, 0) }} 条杂交路线</span>
      </div></header>
      <div id="flower-routes" class="route-filter filter-group-pills" role="group" aria-label="按花种筛选杂交路线">
        <input v-model="keyword" class="wiki-input" placeholder="搜索花卉杂交路线" aria-label="搜索花卉杂交路线" />
        <WikiButton v-for="name in ['', ...routes.map(group => group.species)]" :key="name" type="button" class="filter-pill"
          :class="{ active: species === name }" :aria-pressed="species === name" @click="species = name">{{ name || '全部' }}</WikiButton>
      </div>
      <view v-if="status === 'failed'" class="wiki-row" role="status">
        <text class="wiki-muted">杂交路线加载失败</text>
        <WikiButton type="button" class="btn btn-sm" @click="loadFlowers">重试</WikiButton>
      </view>
      <p v-else-if="status !== 'ready'" class="wiki-muted" role="status">正在读取杂交路线…</p>
      <text v-else class="wiki-muted route-count">共 {{ visible.length }} 条杂交路线</text>
      <div class="grid compact-grid route-cards">
        <CatalogCard v-for="(tree, index) in trees" :id="index === 0 || trees[index - 1].goal.species !== tree.goal.species ? tree.goal.species : undefined"
          :key="tree.goal.plantId" :name="tree.goal.color + tree.goal.species" :icon="tree.goal.icon" :tier="tree.goal.quality?.code ?? tree.goal.quality?.tier" thumb-size="sm">
          <text v-if="tree.goal.species === '矮牵牛'" class="wiki-muted">亲本搭配待国服实测</text>
          <div class="route-viewport"><div class="route-tree" :style="{ '--columns': tree.columns, '--levels': tree.levels }" role="img" :aria-label="tree.label">
            <span v-for="(join, i) in tree.joins" :key="i" class="tree-join" :style="{ '--column': join.left, '--span': join.right - join.left, '--row': tree.levels - join.depth }" aria-hidden="true"><view class="tree-arm" /></span>
            <span v-for="(node, i) in tree.nodes" :key="i" class="route-flower" :class="'is-' + node.kind"
              :data-icon-tier="node.flower.quality?.code ?? node.flower.quality?.tier"
              :style="{ '--column': node.column, '--row': tree.levels - node.depth }" aria-hidden="true">
              <span class="flower-orb"><WikiImage loading="lazy" class="flower-image" v-if="node.flower.icon" :src="asset(node.flower.icon)" alt="" /></span><span>{{ node.flower.color }}</span>
            </span>
          </div></div>
          <view class="route-steps">
            <text v-for="([left, right, goal], i) in tree.steps" :key="i">
              {{ i + 1 }}. {{ flowerName(left) }} × {{ flowerName(right) }} → {{ flowerName(goal) }}
            </text>
          </view>
        </CatalogCard>
      </div>
    </section>
  </WikiShell>
</template>

<style scoped>
  .route-steps { display: grid; gap: 4px; }
  @media (min-width: 761px) { .route-notes, .route-steps, .route-count { display: none; } }
  .cultivation-switcher { margin-bottom: .8rem; }
  .cultivation-section .cultivation-title {
    padding: 6px clamp(10px, 2vw, 18px);
    margin-bottom: 10px;
  }
  .cultivation-section .cultivation-title .section-title-group {
    gap: 3px 7px;
  }
  .route-filter { padding: 3px 3px 5px; scroll-margin-top: 84px; }
  .route-filter .filter-pill { flex: none; cursor: pointer; }
  .grid.route-cards {
    margin-top: 12px;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
  }
  .route-cards .wiki-card { scroll-margin-top: 84px; }
  .route-viewport { container-type: inline-size; overflow-x: auto; padding: 4px 0 2px; }
  .route-tree {
    --slot: 36px;
    /* #ifdef H5 */
    --slot: clamp(32px, calc(100cqi / var(--columns)), 46px);
    /* #endif */
    --node: 48px;
    --arm: 10px;
    --row-height: calc(var(--node) + 2 * var(--arm));
    --branch-ink: var(--purple-ink);
    --branch-ink: color-mix(in srgb, var(--purple-ink) 52%, var(--line-strong));
    position: relative;
    width: calc(var(--columns) * var(--slot));
    height: calc(var(--levels) * var(--row-height) + var(--node));
    margin: 0 auto;
  }
  .tree-join, .route-flower {
    position: absolute;
    left: calc(var(--column) * var(--slot));
  }
  .tree-join {
    top: calc(var(--row) * var(--row-height) + var(--node));
    width: calc(var(--span) * var(--slot));
    height: var(--arm);
    border: 1px solid var(--branch-ink);
    border-top: 0;
    border-radius: 0 0 6px 6px;
  }
  .tree-join .tree-arm {
    position: absolute;
    top: 100%;
    left: 50%;
    width: 1px;
    height: var(--arm);
    background: var(--branch-ink);
  }
  .tree-join .tree-arm::after {
    content: "";
    position: absolute;
    left: -2px;
    bottom: 2px;
    width: 5px;
    height: 5px;
    border-right: 1px solid var(--branch-ink);
    border-bottom: 1px solid var(--branch-ink);
    transform: rotate(45deg);
  }
  .route-flower {
    top: calc(var(--row) * var(--row-height));
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 2px;
    width: calc(var(--slot) - 3px);
    height: var(--node);
    transform: translateX(-50%);
    border-radius: 10px;
    font-size: 12px;
    font-weight: 800;
    line-height: 1.15;
    color: var(--ink);
  }
  .flower-orb { display: grid; place-items: center; }
  .flower-orb .flower-image { width: 27px; height: 27px; object-fit: contain; }

  .flower-guide { margin-top: 12px; scroll-margin-top: 84px; }
  .flower-guide .staples-head {
    margin: 0;
    padding: 9px 14px;
    border-bottom: 1px dashed var(--line-soft);
  }
  .flower-guide .flower-title { margin: 0; font-size: inherit; font-weight: 900; }
  .flower-methods { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .flower-methods .demo-method {
    flex-direction: column;
    align-items: stretch;
  }
  .flower-methods .demo-plot-stage {
    width: 100%;
    height: auto;
    padding: 10px;
  }
  .flower-methods .demo-grid {
    width: min(100%, 220px);
    grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
    grid-auto-rows: auto;
    gap: 4px;
    padding: 6px;
  }
  .flower-methods .demo-cell {
    aspect-ratio: 1;
    font-size: 14px;
  }
  .demo-method-name { margin: 0; }
  .is-red { background: var(--coral-soft); color: var(--coral-ink); }
  .is-white { background: var(--paper-card); border: 1px solid var(--line-strong); }
  .is-purple { background: var(--purple-soft); color: var(--purple-ink); }
  .is-empty { background: var(--green-soft); color: var(--green-dark); border: 1px dashed var(--line-strong); }

  @media (max-width: 640px) {
    .flower-methods { grid-template-columns: minmax(0, 1fr); }
  }
</style>
