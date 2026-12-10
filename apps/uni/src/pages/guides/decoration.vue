<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import type { loadDecorationGuide } from "../../../../../src/lib/decoration";
import { designAcquisitionList, designMaterialList } from "../../../../../src/lib/decoration-materials";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";
import { loadVersionedData } from "../../shared/data";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";
import { matchesTerms, searchTerms } from "../../shared/search";

type Guide = ReturnType<typeof loadDecorationGuide>;
type Plan = Guide["plans"][number];
const guide = ref<Guide>();
const kind = ref("home");
const keyword = ref("");
const active = ref("");
const status = ref("正在读取装修方案…");
const selected = reactive<Record<string, number>>({});
const planKey = (plan: Plan) => plan.kind + "-" + plan.id;
const results = computed(() => {
  const terms = searchTerms(keyword.value);
  return guide.value?.plans.filter(plan => (plan.kind === "habitat") === (kind.value === "habitat")
    && matchesTerms(terms, plan.title, plan.neighbor, plan.request, ...plan.theme)) ?? [];
});
const current = computed(() => results.value.find(plan => planKey(plan) === active.value));
const requirements = computed(() => current.value?.requirements.map((rule, i) => {
  const key = active.value + ":" + i;
  const options = rule.candidateKey ? guide.value!.candidates[rule.candidateKey] : [];
  const item = guide.value!.items[rule.itemId ?? selected[key]];
  return { ...rule, key, options, item };
}) ?? []);
const totals = computed(() => (kind.value === "home" ? ["必装", "全装"] : ["布景清单"]).map(label => {
  const rows = requirements.value.filter(rule => label !== "必装" || rule.required);
  return { label, materials: designMaterialList(rows), acquisitions: designAcquisitionList(rows) };
}));

onLoad(async options => {
  const { q, anchor } = pageOptions(options);
  keyword.value = q ?? "";
  if (anchor?.startsWith("habitat-")) kind.value = "habitat";
  active.value = anchor ?? "";
  await loadVersionedData<Guide>("decoration").then(value => {
    guide.value = value;
    status.value = "";
  }, () => { status.value = "装修数据加载失败"; });
  if (anchor) scrollToAnchor(anchor);
});
</script>

<template>
  <WikiShell active="/guides/decoration/">
    <view class="wiki-stack">
      <view class="filter-bar wiki-stack">
        <text class="wiki-title">家装设计</text>
        <view class="wiki-row">
          <button class="wiki-button" :class="{ 'wiki-button-active': kind === 'home' }" @click="kind = 'home'">友邻家装</button>
          <button class="wiki-button" :class="{ 'wiki-button-active': kind === 'habitat' }" @click="kind = 'habitat'">小栖地</button>
        </view>
        <input v-model="keyword" class="market-input" placeholder="搜索名称、友邻或主题" />
        <text class="wiki-muted">{{ status || '共 ' + results.length + ' 项设计' }}</text>
      </view>
      <view v-for="plan in results" :id="planKey(plan)" :key="planKey(plan)" class="staples-drawer">
        <button type="button" class="staples-head" :aria-expanded="active === planKey(plan)" @click="active = active === planKey(plan) ? '' : planKey(plan)">
          {{ plan.title }}{{ plan.neighbor ? ' · ' + plan.neighbor : '' }}
          <text class="staples-toggle-hint">{{ active === planKey(plan) ? '收起' : '展开' }} ▾</text>
        </button>
        <view v-if="active === planKey(plan)" class="layouts-body">
          <text v-if="plan.request">{{ plan.request }}</text>
          <text v-if="plan.theme.length" class="wiki-muted">{{ plan.theme.join(' · ') }}</text>
          <view v-for="rule in requirements" :key="rule.key" class="wiki-spec wiki-stack">
            <image v-if="rule.item?.icon" :src="asset(rule.item.icon)" class="thumb-sm" mode="aspectFit" lazy-load />
            <text>{{ rule.label }} ×{{ rule.qty }}{{ kind === 'home' ? (rule.required ? ' · 必装' : ' · 选装') : '' }}</text>
            <picker v-if="rule.options.length" :range="['未选择', ...rule.options.map(id => guide!.items[id].name)]"
              :value="rule.options.indexOf(selected[rule.key]) + 1" @change="selected[rule.key] = rule.options[Number($event.detail.value) - 1]">
              <view class="wiki-button">{{ rule.item?.name ?? '选择布置物' }} ▾</view>
            </picker>
            <text v-if="rule.on || rule.size || rule.previewQty !== undefined" class="wiki-muted">
              {{ [rule.on && '放在' + rule.on + '上', rule.size, rule.previewQty !== undefined && '布景预览 ×' + rule.previewQty].filter(Boolean).join(' · ') }}
            </text>
          </view>
          <view v-for="list in totals" :key="list.label" class="wiki-stack">
            <text class="wiki-heading">{{ list.label }} · 材料与获取方式</text>
            <text v-if="!list.materials.length && !list.acquisitions.length" class="wiki-muted">暂无材料或获取方式</text>
            <view v-for="material in list.materials" :key="material.id" class="wiki-row">
              <image v-if="material.icon" :src="asset(material.icon)" class="thumb-sm" mode="aspectFit" lazy-load />
              <text>{{ material.name }} ×{{ material.qty }}</text>
            </view>
            <text v-for="item in list.acquisitions" :key="item.name">{{ item.name }} ×{{ item.qty }} · {{ item.source }}</text>
          </view>
        </view>
      </view>
    </view>
  </WikiShell>
</template>
