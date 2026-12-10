<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import CatalogCard from "../../components/CatalogCard.vue";
import CropLayouts from "../../components/CropLayouts.vue";
import FilterPicker from "../../components/FilterPicker.vue";
import WikiShell from "../../components/WikiShell.vue";
import { loadVersionedData } from "../../shared/data";
import { flowerGrowingGuide, flowerName, type Flower } from "../../shared/gardening";
import { pageOptions } from "../../shared/routes";
import { scrollToAnchor } from "../../shared/links";

const tab = ref("crops");
const species = ref("");
const routes = ref<{ species: string; routes: { goal: Flower; steps: Flower[][] }[] }[]>([]);
const plots = [
  { title: "同色杂交", rows: ["红空红空红", "空红空红空", "红空红空红", "空红空红空", "红空红空红"] },
  { title: "异色杂交", rows: ["白紫白紫白", "紫空紫空紫", "白紫白紫白", "紫空紫空紫", "白紫白紫白"] },
];
const plotTones: Record<string, string> = { 红: "red", 白: "white", 紫: "purple", 空: "empty" };
const status = ref("正在读取杂交路线…");
const visible = computed(() => routes.value.filter(group => !species.value || group.species === species.value).flatMap(group => group.routes));
onLoad(async options => {
  const { anchor } = pageOptions(options);
  if (anchor && anchor !== "crops") tab.value = "flowers";
  await loadVersionedData<typeof routes.value>("cultivation").then(value => {
    routes.value = value;
    if (value.some(group => group.species === anchor)) species.value = anchor!;
    status.value = "";
  }, () => { status.value = "杂交路线加载失败"; });
  if (anchor) scrollToAnchor(anchor);
});
</script>

<template>
  <WikiShell active="/gardening/cultivation/">
    <view class="wiki-stack">
      <view class="filter-bar wiki-stack">
        <text class="wiki-title">种植培育</text>
        <view class="wiki-row">
          <button class="wiki-button" :class="{ 'wiki-button-active': tab === 'crops' }" @click="tab = 'crops'">培育作物</button>
          <button class="wiki-button" :class="{ 'wiki-button-active': tab === 'flowers' }" @click="tab = 'flowers'">培育花卉</button>
        </view>
      </view>
      <view v-if="tab === 'crops'" id="crops"><CropLayouts expanded /></view>
      <view v-else id="flowers" class="wiki-stack">
        <view id="layouts" class="detail-sheet wiki-stack">
          <text class="wiki-heading">花株摆位与浇水</text>
          <text v-for="tip in flowerGrowingGuide" :key="tip">{{ tip }}</text>
          <view class="wiki-row">
            <view v-for="plot in plots" :key="plot.title" class="wiki-stack">
              <text class="wiki-bold">{{ plot.title }}</text>
              <view class="demo-grid" style="--cols:5" :aria-label="plot.title + '摆位'">
                <text v-for="(cell, index) in plot.rows.join('')" :key="index" class="demo-cell" :class="'is-' + plotTones[cell]">
                  {{ cell === '空' ? '·' : cell }}
                </text>
              </view>
            </view>
          </view>
        </view>
        <view id="flower-routes" class="wiki-row">
          <FilterPicker v-model="species" label="花种" :options="routes.map(group => group.species)" />
          <text class="wiki-muted">{{ status || '共 ' + visible.length + ' 条杂交路线' }}</text>
        </view>
        <view class="grid compact-grid">
          <CatalogCard v-for="route in visible" :key="route.goal.plantId" :name="flowerName(route.goal)" :icon="route.goal.icon"
            :tier-label="route.goal.quality?.label" :tier="route.goal.quality?.tier">
            <view class="wiki-stack">
              <text v-for="([left, right, goal], i) in route.steps" :key="i">
                {{ i + 1 }}. {{ flowerName(left) }} × {{ flowerName(right) }} → {{ flowerName(goal) }}
              </text>
            </view>
          </CatalogCard>
        </view>
      </view>
    </view>
  </WikiShell>
</template>
