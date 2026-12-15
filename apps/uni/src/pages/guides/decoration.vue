<script setup lang="ts">
import { useCatalogBatch } from "../../shared/catalog-batch";
import WikiButton from "../../components/WikiButton.vue";
import WikiImage from "../../components/WikiImage.vue";
import { computed, reactive, shallowRef, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import type { loadDecorationGuide } from "../../../../../src/lib/decoration";
import { designAcquisitionList, designMaterialList } from "../../../../../src/lib/decoration-materials";
import DecorationChoice from "../../components/DecorationChoice.vue";
import SearchField from "../../components/SearchField.vue";
import GuideTools from "../../components/GuideTools.vue";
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
const guide = shallowRef<Guide>();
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
// Each plan can contain hundreds of candidates. Build its choices only when it is shown.
const choicesByPlan = new WeakMap<Plan, ReturnType<typeof decorationChoices>[]>();
function choicesFor(plan: Plan) {
  const cached = choicesByPlan.get(plan);
  if (cached) return cached;
  const data = guide.value!;
  const choices = plan.requirements.map(rule => rule.candidateKey
    ? decorationChoices(data.candidates[rule.candidateKey], data.items, plan.theme) : []);
  choicesByPlan.set(plan, choices);
  return choices;
}
function planRequirements(plan: Plan) {
  const planId = planKey(plan);
  const choices = choicesFor(plan);
  return plan.requirements.map((rule, index) => {
    const key = planId + ":" + index;
    const options = choices[index];
    const id = rule.itemId ?? selected[key];
    const item = id === undefined ? undefined : guide.value!.items[id];
    const choice = options.find(option => option.value === id);
    const detail = [rule.on && '放在' + rule.on + '上', rule.size, rule.previewQty !== undefined && '布景预览 ×' + rule.previewQty].filter(Boolean).join(' · ');
    return { ...rule, key, options, item, choice, detail };
  });
}
function materialTotals(rules: ReturnType<typeof planRequirements>) {
  return (kind.value === "home" ? ["必装", "全装"] : [""]).map(label => {
    const rows = rules.filter(rule => label !== "必装" || rule.required);
    return { label, materials: designMaterialList(rows), acquisitions: designAcquisitionList(rows) };
  });
}
const categoryIcons: Record<string, string> = {
  多人椅: "seat", 座椅: "seat", 床: "bed", 置物桌: "table", 置物柜: "cabinet", 置物架: "shelf",
  照明: "light", 照明家具: "light", 厨房电器: "kitchen", 卫浴家具: "bath", 浴缸: "bath",
  娱乐家具: "entertainment", 游乐装饰: "entertainment", 电脑: "entertainment", 窗户: "window",
  地毯: "rug", 日用装饰: "decor", 家居用品: "household", 玩偶: "household", 绿植: "plant", 盆栽: "plant",
  栅栏: "fence", 树: "tree", 灌木: "shrub", 花株: "flower", 炖菜: "meal", 烧烤: "meal", 生日蛋糕: "meal",
  甜点: "meal", 食物: "meal", 饮品: "meal", 水果: "crop", 作物果实: "crop", 奇特果实: "crop", 作物株膳食分类: "crop", 蔬菜株: "crop",
};
const { rendered, afterRender } = useCatalogBatch("decoration",
  () => results.value, [keyword, kind]);
const planRows = computed(() => rendered.value.map(plan => {
  let expanded = true;
  // #ifndef H5
  expanded = active.value === planKey(plan);
  // #endif
  if (!expanded) return { plan, expanded, totals: [], groups: [] };
  const rules = planRequirements(plan);
  return { plan, expanded, totals: materialTotals(rules), groups: plan.kind === "habitat" ? [{ label: "", rules }]
    : [{ label: "必装", rules: rules.filter(rule => rule.required) }, { label: "选装", rules: rules.filter(rule => !rule.required) }] };
}));
const categoryIcon = (rule: Plan["requirements"][number]) => categoryIcons[rule.category?.split("&").at(-1) ?? rule.label];

// 首次展开后保留输入和分页，收起时不再重新请求。
const toolOpen = ref<boolean>();
onLoad(async options => {
  const { q, anchor, tool } = pageOptions(options);
  if (tool === "homes") toolOpen.value = true;
  draft.value = keyword.value = q ?? "";
  active.value = anchor ?? "";
  await loadVersionedData<Guide>("decoration").then(value => {
    guide.value = value;
    const plan = value.plans.find(plan => planKey(plan) === anchor);
    if (plan && plan.kind !== "habitat") kind.value = "home";
    status.value = "";
  }, () => { status.value = "装修数据加载失败"; });
  if (anchor) afterRender(() => scrollToAnchor(anchor));
});

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

const shareOptions = () => ({ path: "/pages/guides/decoration", title: "家装设计", query: { tool: toolOpen.value ? "homes" : undefined } });
onShareAppMessage(() => shareCard(shareOptions()));
onShareTimeline(() => shareTimeline(shareOptions()));
// #endif
</script>

<template>
  <WikiShell active="/guides/decoration/">
    <h1 class="sr-only">家装设计</h1>
    <div class="decoration-guide">
      <div class="design-toolbar">
        <div class="guide-switcher" role="group" aria-label="设计分类">
          <WikiButton v-for="[key, label] in kinds" :key="key" type="button"
            class="guide-switcher-tab" :class="{ 'is-selected': kind === key }" :aria-pressed="kind === key" @click="kind = key">{{ label }}</WikiButton>
        </div>
        <WikiButton class="filter-quick-link" :aria-expanded="!!toolOpen" @click="toolOpen = !toolOpen">房屋升级与评分 {{ toolOpen ? '▴' : '▾' }}</WikiButton>
        <SearchField v-model="draft" class="design-search" input-class="market-input" label="搜索设计名称或友邻"
          @submit="keyword = $event" />
      </div>
      <view v-if="toolOpen !== undefined" v-show="toolOpen">
        <GuideTools kind="homes" embedded />
      </view>
      <view class="design-note">共 {{ results.length }} 项设计</view>
      <p v-if="status" class="wiki-muted">{{ status }}</p>
      <div v-else class="design-table-scroll" tabindex="0" role="region" aria-label="家装设计清单">
        <view class="guide-table design-table" role="table" :class="{ 'is-habitat': kind === 'habitat' }">
          <view class="guide-header guide-row" role="row">
            <view class="guide-cell design-title-column" role="columnheader">设计</view>
            <view class="guide-cell" role="columnheader">{{ kind === 'home' ? '家装清单' : '布景清单' }}</view>
            <view class="guide-cell design-material-column" role="columnheader">材料清单</view>
          </view>
          <view class="guide-body" role="rowgroup">
            <view v-for="row in planRows" :id="planKey(row.plan)" :key="planKey(row.plan)" class="guide-row" role="row">
              <view class="guide-cell guide-title" role="rowheader">
                <strong class="design-name" :title="row.plan.request">{{ row.plan.title }}</strong>
                <WikiButton class="design-toggle filter-quick-link" :aria-expanded="row.expanded"
                  @click="active = row.expanded ? '' : planKey(row.plan)">{{ row.expanded ? '收起' : '展开' }} ▾</WikiButton>
                <view v-if="row.expanded && row.plan.request" class="design-note">{{ row.plan.request }}</view>
                <div v-if="row.plan.kind !== 'habitat'" class="design-meta">
                  <div class="design-meta-header">
                    <WikiLink v-if="row.plan.neighbor" :href="'/neighbors/' + row.plan.npcId + '/'">{{ row.plan.neighbor }}</WikiLink>
                    <span class="tag tag-xs" :class="row.plan.kind === 'basic' ? 'tag-blue' : 'tag-pink'">{{ row.plan.kind === 'basic' ? '基础家装' : '心愿家装' }}</span>
                  </div>
                  <div v-if="row.plan.theme.length" class="design-theme-tags">
                    <span v-for="tag in row.plan.theme" :key="tag" class="tag tag-xs tag-purple">{{ tag }}</span>
                  </div>
                </div>
              </view>
              <view v-if="row.expanded" class="guide-cell" role="cell">
                <div v-for="group in row.groups" :key="group.label" :class="{ 'design-checklist-group': group.label }">
                  <strong v-if="group.label" class="design-checklist-label">{{ group.label }}</strong>
                  <ul v-if="group.rules.length" class="design-requirements" :class="{ 'design-requirements-wide': !group.label }">
                    <li v-for="rule in group.rules" :key="rule.key" class="design-requirement">
                      <div class="design-choice">
                        <view v-if="rule.item?.icon || categoryIcon(rule)" class="design-thumb">
                          <WikiImage v-if="rule.item?.icon" class="design-item-icon" :src="asset(rule.item.icon)" loading="lazy" alt="" />
                          <WikiImage v-else class="design-item-icon design-category-icon"
                            :src="asset('wiki/decoration/' + categoryIcon(rule) + '.png')" alt="" />
                        </view>
                        <div class="design-select">
                          <DecorationChoice v-if="rule.options.length" v-model="selected[rule.key]" :options="rule.options"
                            :placeholder="rule.label" :label="row.plan.title + ' · ' + rule.label + ' ×' + rule.qty" />
                          <span v-else class="design-item-name" :title="[rule.label, rule.detail].filter(Boolean).join(' · ')">{{ rule.label }}</span>
                        </div>
                        <span class="design-qty">×{{ rule.qty }}</span>
                      </div>
                      <view v-if="rule.detail" class="design-note">{{ rule.detail }}</view>
                      <view v-if="rule.choice?.status || rule.choice?.price" class="design-note">
                        {{ [rule.choice.status?.label, rule.choice.price && '格连商店参考价 ' + rule.choice.price].filter(Boolean).join(' · ') }}
                      </view>
                    </li>
                  </ul>
                  <span v-else>—</span>
                </div>
              </view>
              <view v-if="row.expanded" class="guide-cell design-material-total" role="cell">
                <view class="design-note">材料与获取方式</view>
                <div v-for="list in row.totals" :key="list.label" class="design-total-group">
                  <strong v-if="list.label" class="design-total-label">{{ list.label }}</strong>
                  <view class="design-output" :aria-label="row.plan.title + ' · ' + list.label + '材料清单'">
                    <span v-for="material in list.materials" :key="material.id" class="design-material-entry">
                      <WikiImage loading="lazy" class="material-image" v-if="material.icon" :src="asset(material.icon)" alt="" />{{ material.name }} ×{{ material.qty }}
                    </span>
                    <span v-for="item in list.acquisitions" :key="item.name" class="design-acquisition-entry">
                      <template v-if="item.recipeHref">{{ item.name }} · {{ item.source }} ×{{ item.qty }} · <WikiLink :href="item.recipeHref">查看菜谱</WikiLink></template>
                      <template v-else>{{ item.name }} ×{{ item.qty }} · {{ item.source }}</template>
                    </span>
                    <span v-if="!list.materials.length && !list.acquisitions.length">—</span>
                  </view>
                </div>
              </view>
            </view>
          </view>
        </view>
        <view v-if="!planRows.length">没有匹配的设计。</view>
      </div>
    </div>
  </WikiShell>
</template>

<style scoped>
  .design-toolbar {
    display: flex; align-items: center; gap: .65rem;
    justify-content: space-between; flex-wrap: wrap; margin-bottom: 1rem;
  }
  .design-search { width: min(100%, 18rem); align-items: center; }
  .design-table-scroll { overflow-x: auto; border: 1px solid var(--line-soft); border-radius: 12px; }
  .design-table { min-width: 720px; table-layout: fixed; }
  .design-table .guide-cell { padding: .42rem .55rem; }
  .design-table .guide-cell:first-child { position: sticky; left: 0; z-index: 1; }
  .design-note, .design-table .design-toggle { display: none; }
  .design-title-column { width: 11.5rem; }
  .design-table.is-habitat { min-width: 540px; }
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
  .design-total-group .design-output { display: flex; flex-wrap: wrap; gap: .25rem .65rem; line-height: 1.45; }
  .design-total-group .design-material-entry {
    display: inline-flex; align-items: center; gap: .2em; max-inline-size: 100%;
  }
  .design-total-group .design-material-entry .material-image {
    width: 1em; height: 1em; flex: none; object-fit: contain;
  }
  .design-total-group .design-acquisition-entry { flex: 0 0 100%; }
  .design-total-group + .design-total-group { margin-top: .45rem; }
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
  .design-thumb { width: 1.35rem; height: 1.35rem; flex: none; overflow: hidden; }
  .design-item-icon { display: block; width: 100%; height: 100%; object-fit: contain; }
  /* #ifdef H5 */
  /* 只显示与原图轮廓相同的主题色阴影。 */
  .design-category-icon { transform: translateX(-100%); filter: drop-shadow(1.35rem 0 var(--ink-muted)); }
  /* #endif */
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
  /* #ifndef H5 */
  .design-table-scroll { border: 0; }
  .design-table, .design-table.is-habitat { min-width: 0; }
  .design-table .guide-cell:first-child { position: static; }
  .design-thumb, .design-item-icon { width: 32px; height: 32px; }
  /* 分类 PNG 是白色透明剪影，在浅色卡片上需要深色底。 */
  .design-category-icon { background: #79634c; border-radius: 50%; }
  .design-table .guide-cell { padding: 0; }
  .design-note { display: block; color: var(--ink-muted); font-size: 13px; }
  .design-table .design-toggle { display: inline-flex; float: right; }
  .design-name { display: inline; white-space: normal; }
  .design-requirements { grid-template-columns: minmax(0, 1fr); }
  .design-choice { min-height: var(--design-control-height); height: auto; }
  .design-item-name { white-space: normal; }
  /* #endif */
</style>
