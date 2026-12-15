<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import WikiShell from '../../components/WikiShell.vue';
import WikiLink from '../../components/WikiLink.vue';
import WikiButton from '../../components/WikiButton.vue';
import IndexPicker from '../../components/IndexPicker.vue';
import { pageOptions } from '../../shared/routes';
import { catalogError } from '../../shared/data';
import { loadVersionedData } from './data';
import { remainingCost, rewardText, type Souvenirs } from './lib/souvenirs';

const gifts = shallowRef<Souvenirs>();
const failed = ref('');
const npc = ref(0);
const route = computed(() => gifts.value?.routes.find(person => person.npcId === npc.value) ?? gifts.value?.routes[0]);
const progress = ref<Record<number, number>>({});
const done = computed(() => progress.value[route.value?.npcId ?? 0] ?? 0);
const target = ref(0);
const options = computed(() => ['0 档', ...route.value?.levels.map(step => `${step.level} 档`) ?? []]);
const firstTarget = computed(() => Math.max(1, done.value));
const targets = computed(() => options.value.slice(firstTarget.value));
const needed = computed(() => route.value && remainingCost(route.value, done.value, target.value));
const fullCost = computed(() => gifts.value?.routes.reduce((sum, person) =>
  sum + (remainingCost(person, progress.value[person.npcId] ?? 0, person.levels.length) ?? 0), 0));
function select(id: number) {
  npc.value = id;
  target.value = route.value?.levels.length ?? 0;
}
function setDone(level: number) {
  if (!route.value) return;
  progress.value[route.value.npcId] = level;
  target.value = Math.max(target.value, level);
}
async function load() {
  failed.value = '';
  try {
    gifts.value = await loadVersionedData<Souvenirs>('fieldSouvenirs');
    select(npc.value);
  } catch (error) { failed.value = catalogError(error, '纪念礼加载失败'); }
}
onLoad(options => {
  npc.value = Number(pageOptions(options).id) || 0;
  load();
});
// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from '@dcloudio/uni-app';
import { shareCard, shareTimeline } from '../../shared/weixin-share';
function shareOptions() {
  return { path: '/pages/field/souvenirs', title: '沐雪季纪念礼', query: { id: route.value?.npcId } };
}
onShareAppMessage(() => shareCard(shareOptions()));
onShareTimeline(() => shareTimeline(shareOptions()));
// #endif
</script>

<template>
  <WikiShell active="/guides/souvenirs/">
    <view class="field-guide">
      <view class="fg-row">
        <h1 class="fg-title">沐雪季纪念礼</h1>
        <view class="fg-pills"><WikiLink class="fg-link" href="/world/#season">星海奇季</WikiLink></view>
      </view>
      <view v-if="failed" class="fg-row"><text>{{ failed }}</text><WikiButton class="fg-pill" @click="load">重试</WikiButton></view>
      <text v-else-if="!gifts || !route" class="fg-muted">正在读取纪念礼…</text>
      <template v-else>
        <view class="fg-card">
          <view class="fg-pills">
            <WikiButton v-for="person in gifts.routes" :key="person.npcId" class="fg-pill" :class="{ 'is-active': person.npcId === route.npcId }"
              :aria-pressed="person.npcId === route.npcId" @click="select(person.npcId)">{{ person.name }}</WikiButton>
          </view>
          <view class="gift-range">
            <view><text class="fg-muted">已完成</text>
              <IndexPicker label="已完成档位" :model-value="done" :options="options" @update:model-value="setDone" />
            </view>
            <view><text class="fg-muted">目标档位</text>
              <IndexPicker label="目标档位" :model-value="target - firstTarget" :options="targets" @update:model-value="target = firstTarget + $event" />
            </view>
          </view>
          <view class="fg-note" role="status">
            <text class="fg-text">{{ route.name }}到第 {{ target }} 档还需 <text class="fg-number">{{ needed }}</text> {{ gifts.currency.name }}</text>
            <text class="fg-muted">三人全部完成还需 {{ fullCost }} / {{ gifts.totalCost }}。各自进度仅本页有效。</text>
          </view>
        </view>
        <view class="fg-row"><h2 class="fg-heading">{{ route.name }} · 共 {{ route.totalCost }} {{ gifts.currency.name }}</h2><WikiLink class="fg-link" :href="'/neighbors/' + route.npcId + '/'">友邻档案</WikiLink></view>
        <view class="fg-grid">
          <view v-for="step in route.levels" :key="step.level" class="fg-card" :class="{ planned: step.level > done && step.level <= target }">
            <view class="fg-row"><text class="fg-heading">第 {{ step.level }} 档</text><text class="fg-muted">{{ step.level <= done ? '已完成' : step.level <= target ? '计划内' : '目标之后' }}</text></view>
            <view class="fg-row"><text class="fg-number">{{ gifts.currency.name }} ×{{ step.cost }}</text><text class="fg-muted">累计 {{ step.cumulativeCost }}</text></view>
            <text v-for="reward in step.rewards" :key="reward.id" class="fg-text">{{ rewardText(reward) }}</text>
          </view>
        </view>
        <view class="fg-card">
          <h2 class="fg-heading">领取须知</h2>
          <text v-for="note in gifts.notes" :key="note" class="fg-text">{{ note }}</text>
        </view>
        <view class="fg-card">
          <h2 class="fg-heading">{{ gifts.bell.name }}兑换</h2>
          <view v-for="item in gifts.exchanges" :key="item.id" class="fg-row"><text>{{ rewardText(item) }}</text><text class="fg-muted">{{ gifts.bell.name }} ×{{ item.cost }}</text></view>
        </view>
      </template>
    </view>
  </WikiShell>
</template>

<style scoped>
@import './field-guide.css';
.planned { border-color: var(--green-dark); }
.gift-range { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.gift-range .fg-muted { display: block; margin-bottom: 4px; }
</style>
