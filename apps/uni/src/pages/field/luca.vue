<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import WikiShell from '../../components/WikiShell.vue';
import WikiButton from '../../components/WikiButton.vue';
import IndexPicker from '../../components/IndexPicker.vue';
import { catalogError, loadVersionedData } from './data';
import { filterGrowth, growthRoute, upcomingGrowth, type LucaData } from './lib/luca';

const data = shallowRef<LucaData>();
const error = ref('');
const galaxy = ref('');
const levelIndex = ref(0);
const filters = ['全部', '重要解锁', '后续等级', '星系专属'];
const filter = ref(filters[0]);
const query = ref('');
const route = computed(() => data.value ? growthRoute(data.value, galaxy.value) : []);
const options = computed(() => route.value.map(row => `${row.level} 级`));
const current = computed(() => route.value[levelIndex.value]?.level ?? 1);
const future = computed(() => upcomingGrowth(route.value, current.value));
const rows = computed(() => filterGrowth(route.value, current.value, filter.value, query.value));
function reset() {
  filter.value = filters[0];
  query.value = '';
}
async function load() {
  error.value = '';
  try {
    const payload = await loadVersionedData<LucaData>('fieldLuca');
    galaxy.value = payload.galaxies[0];
    data.value = payload;
  } catch (e) { error.value = catalogError(e, '露卡树数据加载失败'); }
}
onLoad(() => { void load(); });

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from '@dcloudio/uni-app';
import { shareCard, shareTimeline } from '../../shared/weixin-share';
const shareOptions = { path: '/pages/field/luca', title: '露卡树成长指南' };
onShareAppMessage(() => shareCard(shareOptions));
onShareTimeline(() => shareTimeline(shareOptions));
// #endif
</script>

<template>
  <WikiShell active="/guides/luca/">
    <view class="field-guide">
      <h1 class="fg-title">露卡树成长</h1>
      <view v-if="error" class="fg-card">
        <text class="fg-text">{{ error }}</text>
        <WikiButton class="fg-pill" @click="load">重试</WikiButton>
      </view>
      <text v-else-if="!data" class="fg-muted">正在读取成长路线…</text>
      <template v-else>
        <view class="fg-card">
          <view class="fg-row">
            <view class="fg-pills">
              <text class="fg-muted">星系</text>
              <WikiButton v-for="name in data.galaxies" :key="name" class="fg-pill" :class="{ 'is-active': galaxy === name }"
                :aria-pressed="galaxy === name" @click="galaxy = name">{{ name }}</WikiButton>
            </view>
            <view class="fg-pills">
              <text class="fg-muted">当前等级</text>
              <WikiButton class="fg-pill stepper" title="降低一级" :disabled="levelIndex === 0" @click="levelIndex--">−</WikiButton>
              <view class="level-picker"><IndexPicker v-model="levelIndex" :options="options" label="当前露卡树等级" /></view>
              <WikiButton class="fg-pill stepper" title="升高一级" :disabled="levelIndex >= route.length - 1" @click="levelIndex++">+</WikiButton>
            </view>
          </view>
          <view class="fg-note">4、14、20 级随星系变化。13 级高山区域等内容还需完成相应任务。</view>
          <view v-if="future.next" class="fg-list" aria-live="polite">
            <view class="fg-row">
              <text class="fg-heading">下一级 · {{ future.next.level }} 级 · {{ future.next.title }}</text>
              <text v-if="future.next.buds != null" class="fg-number">露芽 +{{ future.next.buds }}</text>
            </view>
            <text class="fg-text description">{{ future.next.description }}</text>
            <text v-if="future.next.gainsText" class="fg-number">{{ future.next.gainsText }}</text>
            <view class="remaining fg-list">
              <view class="fg-row"><text class="fg-muted">从下一级到满级</text><text class="fg-text">共 {{ future.buds }} 露芽</text></view>
              <view v-for="gain in future.gains" :key="gain.name" class="fg-row">
                <text class="fg-text">{{ gain.name }} +{{ gain.total }}</text><text class="fg-muted">下次增加 · {{ gain.first }} 级</text>
              </view>
            </view>
          </view>
          <text v-else class="fg-heading">已达到最高等级 · {{ current }} 级</text>
        </view>
        <view class="fg-card">
          <view class="fg-row"><text class="fg-heading">{{ galaxy }}成长路线</text><text class="fg-muted">{{ rows.length }} / {{ route.length }} 级</text></view>
          <input v-model="query" class="fg-input" placeholder="搜等级或内容，如 14、耕地、友邻" aria-label="检索露卡树等级与解锁内容" />
          <view class="fg-pills">
            <WikiButton v-for="name in filters" :key="name" class="fg-pill" :class="{ 'is-active': filter === name }"
              :aria-pressed="filter === name" @click="filter = name">{{ name }}</WikiButton>
            <WikiButton v-if="query || filter !== '全部'" class="fg-pill" @click="reset">重置</WikiButton>
          </view>
          <text v-if="!rows.length" class="fg-muted">没有符合条件的等级，试试重置筛选。</text>
          <view v-for="row in rows" :key="row.level" class="route-step" :class="{ 'at-level': row.level === current }">
            <view class="fg-row">
              <text class="fg-heading"><text class="fg-number">{{ row.level }} 级</text> · {{ row.title }}</text>
              <text class="fg-muted">{{ row.buds == null ? '初始等级' : '露芽 +' + row.buds }}</text>
            </view>
            <view class="fg-pills">
              <text v-if="row.level === current" class="fg-muted">当前等级</text>
              <text v-if="row.galaxy !== '通用'" class="fg-muted">{{ row.galaxy }}星系</text>
              <text v-if="row.level === 13" class="fg-muted">还需完成对应任务</text>
              <text v-if="row.gainsText" class="fg-text">{{ row.gainsText }}</text>
            </view>
            <text class="fg-muted description">{{ row.description }}</text>
          </view>
        </view>
      </template>
    </view>
  </WikiShell>
</template>

<style scoped>
@import './field-guide.css';
.level-picker { width: 86px; text-align: center; }
.field-guide .stepper { min-width: 38px; padding: 6px; font-size: 18px; }
.stepper[disabled] { opacity: .48; }
.description { white-space: pre-line; }
.remaining, .route-step { border-top: 1px solid var(--line-soft); padding-top: 12px; }
.remaining { gap: 5px; }
.route-step { display: grid; gap: 5px; min-width: 0; padding-bottom: 4px; }
.route-step .fg-heading { font-size: 15px; }
.route-step.at-level { border-radius: 12px; padding: 12px; background: var(--paper-soft); }
</style>
