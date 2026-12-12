<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import type { loadDecorationGuide } from "../../../../../src/lib/decoration";
import { designAcquisitionList, designMaterialList } from "../../../../../src/lib/decoration-materials";
// #ifdef H5
import DecorationChoice from "../../components/DecorationChoice.vue";
// #endif
import SearchField from "../../components/SearchField.vue";
import WikiShell from "../../components/WikiShell.vue";
import WikiLink from "../../components/WikiLink.vue";
import { asset } from "../../shared/assets";
import { loadVersionedData } from "../../shared/data";
import { decorationChoices } from "../../shared/decoration";
import { scrollToAnchor } from "../../shared/links";
import { pageOptions } from "../../shared/routes";
import { matchesTerms, searchTerms } from "../../shared/search";

type Guide = ReturnType<typeof loadDecorationGuide>;
type Plan = Guide["plans"][number];
const guide = ref<Guide>();
const kinds = [["habitat", "小栖地"], ["home", "友邻家装"]] as const;
const kind = ref<"home" | "habitat">("habitat");
const keyword = ref("");
const draft = ref("");
const active = ref("");
const status = ref("正在读取装修方案…");
const selected = reactive<Record<string, number | undefined>>({});
const planKey = (plan: Plan) => plan.kind + "-" + plan.id;
const results = computed(() => {
  const terms = searchTerms(keyword.value);
  return guide.value?.plans.filter(plan => (plan.kind === "habitat") === (kind.value === "habitat")
    && matchesTerms(terms, plan.title, plan.neighbor, plan.request, ...plan.theme)) ?? [];
});
const current = computed(() => results.value.find(plan => planKey(plan) === active.value));
const choicesByPlan = computed(() => {
  const data = guide.value;
  return new Map(data?.plans.map(plan => [planKey(plan), plan.requirements.map(rule => rule.candidateKey
    ? decorationChoices(data.candidates[rule.candidateKey], data.items, plan.theme) : [])]));
});
function planRequirements(plan: Plan) {
  const planId = planKey(plan);
  const choices = choicesByPlan.value.get(planId)!;
  return plan.requirements.map((rule, index) => {
    const key = planId + ":" + index;
    const options = choices[index];
    const id = rule.itemId ?? selected[key];
    const item = id === undefined ? undefined : guide.value!.items[id];
    const optionIndex = options.findIndex(option => option.value === id);
    return { ...rule, key, options, item, optionIndex, choice: options[optionIndex] };
  });
}
const requirements = computed(() => current.value ? planRequirements(current.value) : []);
function materialTotals(rules: ReturnType<typeof planRequirements>) {
  return (kind.value === "home" ? ["必装", "全装"] : [""]).map(label => {
    const rows = rules.filter(rule => label !== "必装" || rule.required);
    return { label, materials: designMaterialList(rows), acquisitions: designAcquisitionList(rows) };
  });
}
const totals = computed(() => materialTotals(requirements.value));
// #ifdef H5
const categoryIcons: Record<string, string> = {
  多人椅: "seat", 座椅: "seat", 床: "bed", 置物桌: "table", 置物柜: "cabinet", 置物架: "shelf",
  照明: "light", 照明家具: "light", 厨房电器: "kitchen", 卫浴家具: "bath", 浴缸: "bath",
  娱乐家具: "entertainment", 游乐装饰: "entertainment", 电脑: "entertainment", 窗户: "window",
  地毯: "rug", 日用装饰: "decor", 家居用品: "household", 玩偶: "household", 绿植: "plant", 盆栽: "plant",
  栅栏: "fence", 树: "tree", 灌木: "shrub", 花株: "flower", 炖菜: "meal", 烧烤: "meal", 生日蛋糕: "meal",
  甜点: "meal", 食物: "meal", 饮品: "meal", 水果: "crop", 作物果实: "crop", 奇特果实: "crop", 作物株膳食分类: "crop", 蔬菜株: "crop",
};
const planRows = computed(() => results.value.map(plan => {
  const rules = planRequirements(plan);
  return { plan, totals: materialTotals(rules), groups: plan.kind === "habitat" ? [{ label: "", rules }]
    : [{ label: "必装", rules: rules.filter(rule => rule.required) }, { label: "选装", rules: rules.filter(rule => !rule.required) }] };
}));
const categoryIcon = (rule: Plan["requirements"][number]) => categoryIcons[rule.category?.split("&").at(-1) ?? rule.label];
// #endif

onLoad(async options => {
  const { q, anchor } = pageOptions(options);
  draft.value = keyword.value = q ?? "";
  active.value = anchor ?? "";
  await loadVersionedData<Guide>("decoration").then(value => {
    guide.value = value;
    const plan = value.plans.find(plan => planKey(plan) === anchor);
    if (plan && plan.kind !== "habitat") kind.value = "home";
    status.value = "";
  }, () => { status.value = "装修数据加载失败"; });
  if (anchor) scrollToAnchor(anchor);
});
</script>

<template>
  <WikiShell active="/guides/decoration/">
    <!-- #ifdef H5 -->
    <h1 class="sr-only">家装设计</h1>
    <div class="decoration-guide">
      <div class="design-toolbar">
        <div class="guide-switcher" role="group" aria-label="设计分类">
          <button v-for="[key, label] in kinds" :key="key" type="button"
            class="guide-switcher-tab" :aria-pressed="kind === key" @click="kind = key">{{ label }}</button>
        </div>
        <SearchField v-model="draft" class="design-search" input-class="market-input" label="搜索设计名称或友邻"
          @submit="keyword = $event" />
      </div>
      <p v-if="status" class="wiki-muted">{{ status }}</p>
      <div v-else class="design-table-scroll" tabindex="0" role="region" aria-label="家装设计清单">
        <table class="design-table" :class="{ 'is-habitat': kind === 'habitat' }">
          <colgroup><col class="design-title-column" /><col /><col class="design-material-column" /></colgroup>
          <thead><tr><th scope="col">设计</th><th scope="col">{{ kind === 'home' ? '家装清单' : '布景清单' }}</th><th scope="col">材料清单</th></tr></thead>
          <tbody>
            <tr v-for="{ plan, groups, totals: sums } in planRows" :id="planKey(plan)" :key="planKey(plan)">
              <th scope="row">
                <strong class="design-name" :title="plan.request">{{ plan.title }}</strong>
                <div v-if="plan.kind !== 'habitat'" class="design-meta">
                  <div class="design-meta-header">
                    <WikiLink v-if="plan.neighbor" :href="'/neighbors/' + plan.npcId + '/'">{{ plan.neighbor }}</WikiLink>
                    <span class="tag tag-xs" :class="plan.kind === 'basic' ? 'tag-blue' : 'tag-pink'">{{ plan.kind === 'basic' ? '基础家装' : '心愿家装' }}</span>
                  </div>
                  <div v-if="plan.theme.length" class="design-theme-tags">
                    <span v-for="tag in plan.theme" :key="tag" class="tag tag-xs tag-purple">{{ tag }}</span>
                  </div>
                </div>
              </th>
              <td>
                <div v-for="group in groups" :key="group.label" :class="{ 'design-checklist-group': group.label }">
                  <strong v-if="group.label" class="design-checklist-label">{{ group.label }}</strong>
                  <ul v-if="group.rules.length" class="design-requirements" :class="{ 'design-requirements-wide': !group.label }">
                    <li v-for="rule in group.rules" :key="rule.key" class="design-requirement">
                      <div class="design-choice">
                        <span v-if="rule.item?.icon || categoryIcon(rule)" class="market-quality-icon design-thumb"
                          :style="!rule.item?.icon && categoryIcon(rule) ? { '--design-category-image': 'url(' + asset('wiki/decoration/' + categoryIcon(rule) + '.png') + ')' } : undefined">
                          <img v-if="rule.item?.icon" :src="asset(rule.item.icon)" alt="" loading="lazy" />
                        </span>
                        <div class="design-select">
                          <DecorationChoice v-if="rule.options.length" v-model="selected[rule.key]" :options="rule.options"
                            :placeholder="rule.label" :label="plan.title + ' · ' + rule.label + ' ×' + rule.qty" />
                          <span v-else class="design-item-name" :title="[rule.label, rule.on && '放在' + rule.on + '上', rule.size, rule.previewQty !== undefined && '布景预览 ×' + rule.previewQty].filter(Boolean).join(' · ')">{{ rule.label }}</span>
                        </div>
                        <span class="design-qty">×{{ rule.qty }}</span>
                      </div>
                    </li>
                  </ul>
                  <span v-else>—</span>
                </div>
              </td>
              <td class="design-material-total">
                <div v-for="list in sums" :key="list.label" class="design-total-group">
                  <strong v-if="list.label" class="design-total-label">{{ list.label }}</strong>
                  <output :aria-label="plan.title + ' · ' + list.label + '材料清单'">
                    <span v-for="material in list.materials" :key="material.id" class="design-material-entry">
                      <img v-if="material.icon" :src="asset(material.icon)" alt="" loading="lazy" />{{ material.name }} ×{{ material.qty }}
                    </span>
                    <span v-for="item in list.acquisitions" :key="item.name" class="design-acquisition-entry">{{ item.name }} ×{{ item.qty }} · {{ item.source }}</span>
                    <span v-if="!list.materials.length && !list.acquisitions.length">—</span>
                  </output>
                </div>
              </td>
            </tr>
            <tr v-if="!planRows.length"><td colspan="3">没有匹配的设计。</td></tr>
          </tbody>
        </table>
      </div>
    </div>
    <!-- #endif -->
    <!-- #ifndef H5 -->
    <view class="wiki-stack">
      <view class="filter-bar wiki-stack">
        <text class="wiki-title">家装设计</text>
        <view class="wiki-row">
          <button v-for="[key, label] in kinds" :key="key" class="wiki-button"
            :class="{ 'wiki-button-active': kind === key }" @click="kind = key">{{ label }}</button>
        </view>
        <SearchField v-model="draft" input-class="market-input" label="搜索名称、友邻或主题"
          @submit="keyword = $event" />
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
            <picker v-if="rule.options.length" :range="['未选择', ...rule.options.map(option => option.pickerLabel)]"
              :value="rule.optionIndex + 1" @change="selected[rule.key] = rule.options[Number($event.detail.value) - 1]?.value">
              <view class="wiki-button">{{ rule.item?.name ?? '选择布置物' }} ▾</view>
            </picker>
            <text v-if="rule.choice?.status || rule.choice?.price" class="wiki-muted">
              {{ [rule.choice.status?.label, rule.choice.price && '格连商店参考价 ' + rule.choice.price].filter(Boolean).join(' · ') }}
            </text>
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
    <!-- #endif -->
  </WikiShell>
</template>

<style scoped>
/* #ifdef H5 */

  .design-toolbar {
    display: flex; align-items: center; gap: .65rem;
    justify-content: space-between; flex-wrap: wrap; margin-bottom: 1rem;
  }
  .design-search { width: min(100%, 18rem); align-items: center; }
  .design-table-scroll { overflow-x: auto; border: 1px solid var(--line-soft); border-radius: 12px; }
  .design-table {
    width: 100%; min-width: 720px; table-layout: fixed;
    border-collapse: separate; border-spacing: 0; font-size: .83rem;
  }
  .design-table th, .design-table td {
    padding: .42rem .55rem; text-align: left; vertical-align: top; border-bottom: 1px solid var(--line-soft);
  }
  .design-table thead th { background: var(--paper-warm); }
  .design-table tbody tr { background: var(--paper-card); }
  .design-table tbody tr:nth-child(even of :not([hidden])) { background: var(--paper-soft); }
  .design-table tbody tr:nth-last-child(1 of :not([hidden])) > * { border-bottom: 0; }
  .design-title-column { width: 11.5rem; }
  .design-table th:first-child { position: sticky; left: 0; z-index: 1; }
  .design-table.is-habitat { min-width: 540px; }
  .design-table tbody th { background: inherit; }
  .design-name { display: block; font-size: .95rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .design-meta { display: flex; flex-direction: column; align-items: flex-start; gap: .4rem; margin-top: .3rem; font-weight: 400; }
  .design-checklist-group { display: grid; grid-template-columns: 2.5em minmax(0, 1fr); gap: .4rem; }
  .design-checklist-group + .design-checklist-group { margin-top: .45rem; }
  .design-checklist-label { padding-top: .55rem; }
  .design-meta-header { display: flex; align-items: center; gap: .3rem; white-space: nowrap; }
  .design-theme-tags { display: flex; flex-wrap: wrap; gap: .25rem .35rem; }
  .design-material-column { width: 23%; }
  .design-table .design-material-total { padding-inline: .75rem; }
  .design-material-total { overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
  .design-total-label { display: block; margin-bottom: .15rem; }
  .design-total-group output { display: flex; flex-wrap: wrap; gap: .25rem .65rem; line-height: 1.45; }
  .design-total-group .design-material-entry {
    display: inline-flex; align-items: center; gap: .2em; max-inline-size: 100%;
  }
  .design-total-group .design-material-entry img {
    width: 1em; height: 1em; flex: none; object-fit: contain;
  }
  .design-total-group .design-acquisition-entry { flex: 0 0 100%; }
  .design-total-group + .design-total-group { margin-top: .45rem; }
  [hidden] { display: none !important; }
  @media (max-width: 640px) {
    .design-search { width: 100%; }
    .design-material-column { width: 12rem; }
  }

  .design-requirements {
    display: grid;
    --design-control-height: 38px;
    --design-column-share: calc((100% - 2 * var(--design-column-gap)) / 3);
    --design-column-gap: .4rem;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, max(14rem, var(--design-column-share))), 1fr));
    gap: .35rem var(--design-column-gap);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .design-requirements-wide {
    --design-column-share: calc((100% - 3 * var(--design-column-gap)) / 4);
    grid-template-columns: repeat(auto-fill, minmax(min(100%, max(12rem, var(--design-column-share))), 1fr));
  }
  .design-requirement { min-width: 0; }
  .design-choice {
    display: flex;
    align-items: center;
    gap: .35rem;
    block-size: var(--design-control-height);
    box-sizing: border-box;
    padding-inline: .55rem;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-pill);
    background: var(--paper-card);
    color: var(--ink);
  }
  .design-choice:focus-within { border-color: var(--yellow-hover); }
  .design-thumb { width: 1.35rem; height: 1.35rem; flex: none; position: relative; }

  .design-thumb[style]::before {
    content: ""; position: absolute; inset: 0; background: var(--ink-muted);
    mask: var(--design-category-image) center / contain no-repeat;
  }
  .design-qty { flex: none; width: 3ch; text-align: right; color: var(--ink-muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .design-select {
    flex: 1; position: relative; min-width: 0; align-self: stretch;
    display: flex; flex-direction: column; justify-content: center; font-size: .95rem;
  }
  .design-item-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .design-search { box-sizing: border-box; }
  @media (max-width: 560px) {
    .design-requirements { --design-control-height: 42px; }
    .design-search { max-width: 100%; }
  }
/* #endif */
</style>
