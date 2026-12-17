<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import WikiButton from './WikiButton.vue';
import WikiLink from './WikiLink.vue';
import { loadVersionedData } from '../shared/data';
import { upgrade, type Homes } from '../shared/field/homes';
import { findFlowers, type Hair } from '../shared/field/hair';
import type { Cooking } from '../shared/field/cooking';

const props = defineProps<{ kind: 'homes' | 'hair' | 'cooking'; embedded?: boolean }>();
const emit = defineEmits<{ select: [id: number] }>();
const homes = shallowRef<Homes>();
const hair = shallowRef<Hair>();
const cooking = shallowRef<Cooking>();
const failed = ref(false);
async function load() {
  failed.value = false;
  try {
    if (props.kind === 'homes') homes.value = await loadVersionedData<Homes>('fieldHomes');
    else if (props.kind === 'hair') hair.value = await loadVersionedData<Hair>('fieldHair');
    else cooking.value = await loadVersionedData<Cooking>('fieldCooking');
  } catch { failed.value = true; }
}
void load();

const current = ref(1);
const target = ref(5);
const plan = computed(() => homes.value && upgrade(homes.value.levels, current.value, target.value));
function selectCurrent(level: number) {
  current.value = level;
  target.value = Math.max(level, target.value);
}

const exchange = ref(false);
const qualities = computed(() => [...new Set(hair.value?.flowers.map(row => row.quality))]);
const query = ref('');
const filter = ref('');
const page = ref(1);
const size = 12;
const flowers = computed(() => hair.value ? findFlowers(exchange.value ? hair.value.exchangeFlowers : hair.value.flowers, query.value, exchange.value ? '' : filter.value) : []);
const count = computed(() => flowers.value.length);
const pages = computed(() => Math.ceil(count.value / size));
const visibleFlowers = computed(() => flowers.value.slice((page.value - 1) * size, page.value * size));
watch([query, filter, exchange], () => { page.value = 1; });
function clear() { query.value = ''; filter.value = ''; }
</script>

<template>
  <view class="field-guide">
    <view v-if="!homes && !hair && !cooking" class="fg-card" role="status">
      {{ failed ? '资料加载失败' : '正在读取资料…' }}
      <WikiButton v-if="failed" class="fg-pill" @click="load">重新加载</WikiButton>
    </view>
    <template v-else-if="homes">
      <h1 v-if="!embedded" class="fg-title">房屋升级与评分</h1>
      <view class="fg-subtitle">选择现在的住所和想搬进的新家，看看还要攒多少碎钱。</view>
      <view v-if="plan" class="fg-card fg-list">
        <view class="fg-row"><text class="fg-heading">当前等级</text><text>{{ plan.from.name }}</text></view>
        <view class="levels">
          <WikiButton v-for="row in homes.levels" :key="row.level" class="fg-pill" :class="{ 'is-active': row.level === current }" :title="'当前 ' + row.name" @click="selectCurrent(row.level)">{{ row.level }}级</WikiButton>
        </view>
        <view class="fg-row"><text class="fg-heading">目标等级</text><text>{{ plan.to.name }}</text></view>
        <view class="levels">
          <WikiButton v-for="row in homes.levels" :key="row.level" class="fg-pill" :class="{ 'is-active': row.level === target }" :disabled="row.level < current" :title="'目标 ' + row.name" @click="target = row.level">{{ row.level }}级</WikiButton>
        </view>
        <view class="fg-note" aria-live="polite">
          <view class="fg-row"><text>{{ target === current ? '已达目标' : '剩余升级费用' }}</text><text class="fg-number">{{ plan.remaining }} {{ homes.currency }}</text></view>
          <view v-if="target > current" class="fg-muted">共升级 {{ target - current }} 次 · {{ plan.to.requiredScore === null ? '无评分要求' : '目标评分至少 ' + plan.to.requiredScore + ' 分' }}</view>
        </view>
      </view>
      <view class="fg-card fg-list">
        <view class="fg-heading">各级住所</view>
        <view v-for="row in homes.levels" :key="row.level" class="house" :class="{ planned: row.level > current && row.level <= target }">
          <view class="fg-row"><strong>{{ row.level }}级 · {{ row.name }}</strong><text>{{ row.cost === null ? '初始住所' : row.cost + ' ' + homes.currency }}</text></view>
          <view class="fg-muted">室外 {{ row.outdoor }} · 室内 {{ row.indoor }}</view>
          <view v-if="row.requiredScore !== null" class="fg-text">评分达到 {{ row.requiredScore }} 分</view>
        </view>
        <view class="fg-muted">{{ homes.notes[1] }}</view>
      </view>
      <view class="fg-card fg-list">
        <view class="fg-row"><text class="fg-heading">评分档位</text><WikiLink v-if="!embedded" class="fg-link" href="/guides/decoration/">查看家装设计</WikiLink></view>
        <view class="fg-text">{{ homes.notes[0] }}</view>
        <view class="fg-muted">{{ homes.notes[2] }}</view>
        <view v-for="item in homes.criteria" :key="item.name" class="house">
          <view class="fg-row"><strong>{{ item.name }}</strong><text v-if="item.cap !== null" class="fg-muted">上限 {{ item.cap }} 分</text></view>
          <view v-if="item.perUnit !== null" class="fg-text">每件加 {{ item.perUnit }} 分</view>
          <view v-else class="fg-pills"><text v-for="tier in item.tiers" :key="tier.threshold" class="fg-text">达到 {{ tier.threshold }} → {{ tier.points > 0 ? '+' : '' }}{{ tier.points }} 分</text></view>
        </view>
      </view>
    </template>
    <template v-else-if="hair">
      <h1 v-if="!embedded" class="fg-title">染发与花材</h1>
      <view class="fg-subtitle">查鲜花用途，对照全染、挑染和璀璨发色的兑换条件。</view>
      <view class="fg-card fg-list">
        <view class="fg-row"><text class="fg-heading">花材查询</text><WikiLink v-if="!embedded" class="fg-link" href="/gardening/flowers/">花卉图鉴</WikiLink></view>
        <view class="fg-pills">
          <WikiButton class="fg-pill" :class="{ 'is-active': !exchange }" @click="exchange = false">全染花材</WikiButton>
          <WikiButton class="fg-pill" :class="{ 'is-active': exchange }" @click="exchange = true">妮妙兑换候选</WikiButton>
        </view>
        <view class="fg-muted">{{ exchange ? hair.notes[1] : hair.notes[0] }}</view>
        <input v-model="query" class="fg-input" placeholder="搜索花名或材料编号" aria-label="搜索花名或材料编号" />
        <view v-if="!exchange" class="fg-pills">
          <WikiButton class="fg-pill" :class="{ 'is-active': !filter }" @click="filter = ''">全部品质</WikiButton>
          <WikiButton v-for="q in qualities" :key="q" class="fg-pill" :class="{ 'is-active': filter === q }" @click="filter = q">{{ q }}</WikiButton>
        </view>
        <view class="fg-row">
          <text class="fg-muted" aria-live="polite">{{ count ? '共 ' + count + ' 种 · 点击花名查看种植资料' : '没有匹配的花材' }}</text>
          <WikiButton v-if="query || (!exchange && filter)" class="fg-pill" @click="clear">清除筛选</WikiButton>
        </view>
        <view class="flowers">
          <WikiButton v-for="flower in visibleFlowers" :key="flower.id" class="flower fg-link" aria-haspopup="dialog"
            :title="'查看' + flower.name + '的花卉卡片'" @click="emit('select', flower.id)">
            <view>{{ flower.name }}</view><view class="fg-muted">{{ flower.quality }}品质</view>
          </WikiButton>
        </view>
        <view v-if="pages > 1" class="fg-row">
          <WikiButton class="fg-pill" :disabled="page <= 1" @click="page--">上一页</WikiButton>
          <text class="fg-muted">{{ page }} / {{ pages }}</text>
          <WikiButton class="fg-pill" :disabled="page >= pages" @click="page++">下一页</WikiButton>
        </view>
      </view>
      <view class="fg-card fg-list">
        <view class="fg-heading">染发与兑换</view>
        <view v-for="mode in hair.modes" :key="mode.name" class="fg-note">
          <view class="fg-row"><strong>{{ mode.name }}</strong><text>兑换需 {{ mode.exchangeName }} × {{ mode.exchangeCost }}</text></view>
          <view class="fg-text">{{ mode.description }}</view>
        </view>
        <view class="fg-muted">{{ hair.notes[2] }}</view>
      </view>
      <view class="fg-card fg-list">
        <view class="fg-heading">全染与挑染普通色系</view>
        <view class="fg-pills"><text v-for="color in hair.colors" :key="color.name" class="tone">{{ color.name }}</text></view>
        <view class="fg-muted">无法根据花材颜色确定染发结果。</view>
      </view>
    </template>
    <template v-else-if="cooking">
      <h1 v-if="!embedded" class="fg-title">烹饪熟练度</h1>
      <view class="fg-card fg-list">
        <view class="fg-row"><text class="fg-heading">熟练度与售价加成</text><WikiLink v-if="!embedded" class="fg-link" href="/cooking/">查看菜肴与盛宴</WikiLink></view>
        <view class="fg-text">{{ cooking.notes[0] }}</view>
        <view class="fg-pills">
          <text v-for="(row, index) in cooking.stages" :key="row.name" class="fg-note">{{ index + 1 }} 星 · {{ row.name }} +{{ row.bonusPercent }}%</text>
        </view>
        <view class="fg-muted">在菜肴卡片上换食材、点星级，售价和利润会随之更新。实际售价以游戏结算为准。</view>
      </view>
    </template>
  </view>
</template>

<style scoped>
@import '../pages/field/field-guide.css';
.levels { display: grid; grid-template-columns: repeat(5,minmax(0,1fr)); gap: 5px; }
.levels .fg-pill { padding-inline: 0; min-width: 0; width: 100%; }
.levels .fg-pill[disabled] { opacity: .45; }
.house { padding: 10px; border-radius: 12px; background: var(--paper-soft); }
.house.planned { background: var(--paper-warm); }
.flowers { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 8px; }
.flower.fg-link { display: block; width: 100%; padding: 9px; border: 0; border-radius: 12px; background: var(--paper-soft); text-align: left; line-height: 1.5; }
.flower.fg-link::after { border: 0; }
.tone { background: var(--paper-warm); padding: 4px 10px; border-radius: 12px; }
@media (min-width: 640px) { .flowers { grid-template-columns: repeat(4,minmax(0,1fr)); } }
</style>
