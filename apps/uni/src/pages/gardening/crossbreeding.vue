<script setup lang="ts">
import { computed, getCurrentInstance, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import CatalogCard from "../../components/CatalogCard.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";
import { loadVersionedData } from "../../shared/data";
import { flowerGrowingGuide, flowerName, type Flower, type GardeningData } from "../../shared/gardening";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";

const owner = getCurrentInstance()?.proxy;
const groups = ref<{ species: string; recipes: Flower[][] }[]>();
const failed = ref(false);
const showRecipes = ref(false);

const routes = computed(() => groups.value?.flatMap(({ species, recipes }) => {
  const byResult = new Map(recipes.map(([a, b, result]) => [result.plantId, [a, b]]));
  const parentIds = new Set(recipes.flatMap(([a, b]) => [a.plantId, b.plantId]));
  return recipes.filter(([, , result]) => !parentIds.has(result.plantId)).map(([, , goal], step) => {
    const nodes: { flower: Flower; column: number; depth: number; kind: string }[] = [];
    const joins: { left: number; right: number; depth: number }[] = [];
    const ancestors = new Set<number>();
    let columns = 0;
    let levels = 0;

    function place(flower: Flower, depth: number): number {
      const id = flower.plantId;
      const parents = ancestors.has(id) ? undefined : byResult.get(id);
      levels = Math.max(levels, depth);
      if (!parents) {
        const column = columns++ + 0.5;
        nodes.push({ flower, column, depth, kind: "parent" });
        return column;
      }
      ancestors.add(id);
      const left = place(parents[0], depth + 1);
      const right = place(parents[1], depth + 1);
      ancestors.delete(id);
      const column = (left + right) / 2;
      joins.push({ left, right, depth: depth + 1 });
      nodes.push({ flower, column, depth, kind: depth ? "hybrid" : "goal" });
      return column;
    }

    place(goal, 0);
    return { goal, id: step === 0 ? species : "flower-goal-" + goal.plantId, nodes, joins, columns, levels };
  });
}) ?? []);

onLoad(options => {
  const { anchor } = pageOptions(options);
  loadVersionedData<GardeningData>("gardening").then(data => {
    const flowers = new Map(data.flowers.map(flower => [flower.plantId, flower]));
    groups.value = [...data.flowerRecipes]
      .sort((a, b) => Number(b.species === "百子莲") - Number(a.species === "百子莲"))
      .map(({ species, recipes }) => ({
        species, recipes: recipes.map(({ parentA, parentB, result }) =>
          [flowers.get(parentA)!, flowers.get(parentB)!, flowers.get(result)!]),
      }));
    if (anchor) scrollToAnchor(anchor, owner);
  }, () => { failed.value = true; });
});
</script>

<template>
  <WikiShell active="/gardening/flowers/crossbreeding/">
    <view class="wiki-stack">
      <view class="detail-sheet wiki-stack">
        <view class="route-toolbar">
          <h1 class="route-heading">花卉杂交路线</h1>
          <WikiLink href="/gardening/flowers/#layouts" class="btn btn-secondary btn-sm">← 返回花卉图鉴</WikiLink>
        </view>
        <text class="wiki-heading" role="heading" aria-level="2">培育指引</text>
        <text v-for="tip in flowerGrowingGuide" :key="tip">{{ tip }}</text>
      </view>
      <text v-if="!groups" role="status">{{ failed ? "杂交路线加载失败" : "正在读取杂交配方…" }}</text>
      <view class="grid compact-grid route-cards">
        <CatalogCard v-for="route in routes" :id="route.id" :key="route.goal.plantId" :name="flowerName(route.goal)"
          :icon="route.goal.icon" :tier="route.goal.quality?.tier" :tier-label="route.goal.quality?.label">
          <view class="route-viewport">
            <view class="route-tree" :style="{ '--columns': route.columns, '--levels': route.levels }"
              :aria-label="flowerName(route.goal) + '杂交树'">
              <view v-for="(join, index) in route.joins" :key="index" class="tree-join" aria-hidden="true"
                :style="{ '--column': join.left, '--span': join.right - join.left, '--row': route.levels - join.depth }"><i /></view>
              <view v-for="(node, index) in route.nodes" :key="index" class="route-flower" :class="'is-' + node.kind"
                :style="{ '--column': node.column, '--row': route.levels - node.depth }">
                <view class="flower-orb"><image class="recipe-icon" :src="asset(node.flower.icon)" mode="aspectFit" lazy-load /></view>
                <text>{{ node.flower.color }}</text>
              </view>
            </view>
          </view>
        </CatalogCard>
      </view>
      <button type="button" class="wiki-button" :aria-expanded="showRecipes" @click="showRecipes = !showRecipes">
        {{ showRecipes ? '收起杂交配方表' : '查看全部杂交配方表' }}
      </button>
      <template v-if="showRecipes">
        <view v-for="(group, groupIndex) in groups" :id="'flower-route-' + groupIndex" :key="group.species" class="detail-sheet route-card wiki-stack">
          <text class="wiki-heading" role="heading" aria-level="2">{{ group.species }}</text>
          <view role="table" :aria-label="group.species + '杂交配方'">
            <view class="recipe-row wiki-muted" role="row">
              <text role="columnheader">亲本一</text>
              <text role="columnheader">亲本二</text>
              <text role="columnheader">培育结果</text>
            </view>
            <view v-for="(recipe, index) in group.recipes" :key="index" class="recipe-row" role="row">
              <view v-for="(flower, position) in recipe" :key="position" class="recipe-flower" role="cell">
                <view v-if="flower.icon" class="flower-orb"><image class="recipe-icon" :src="asset(flower.icon)" mode="aspectFit" lazy-load /></view>
                <text>{{ flowerName(flower) }}</text>
              </view>
            </view>
          </view>
        </view>
      </template>
    </view>
  </WikiShell>
</template>

<style scoped>
.recipe-row { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; padding: 7px 0; border-bottom: 1px solid var(--line); }
.recipe-flower { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; }
.recipe-icon { width: 30px; height: 30px; }

.route-heading { margin: 0; color: var(--ink); font-size: clamp(18px, 5vw, 23px); font-weight: 900; line-height: 1.25; }
.route-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.route-toolbar .btn { flex: none; white-space: nowrap; }
.grid.route-cards {
  margin-top: 12px;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
}
.route-cards :deep(.wiki-card[id]) { scroll-margin-top: 84px; }
.route-viewport { container-type: inline-size; overflow-x: auto; padding: 4px 0 2px; }
.route-tree {
  --slot: 42px;
  --node: 48px;
  --arm: 10px;
  --row-height: calc(var(--node) + 2 * var(--arm));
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
.tree-join i {
  position: absolute;
  top: 100%;
  left: 50%;
  width: 1px;
  height: var(--arm);
  background: var(--branch-ink);
}
.tree-join i::after {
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
  border: 1px solid var(--line-soft);
  border-radius: 10px;
  background: var(--paper-soft);
  font-size: 12px;
  font-weight: 800;
  line-height: 1.15;
  color: var(--ink);
}
.flower-orb { display: grid; place-items: center; }
.flower-orb .recipe-icon { width: 27px; height: 27px; }
.route-flower.is-hybrid { background: color-mix(in srgb, var(--purple-soft) 55%, var(--paper-card)); }
.route-flower.is-goal { background: var(--purple-soft); color: var(--purple-ink); border-color: var(--branch-ink); }
</style>
