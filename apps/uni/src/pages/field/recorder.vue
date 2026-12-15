<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import WikiShell from '../../components/WikiShell.vue';
import WikiButton from '../../components/WikiButton.vue';
import { catalogError, loadVersionedData } from './data';
import { rewardText, scoreProgress, type RecorderData } from './lib/recorder';

const data = shallowRef<RecorderData>();
const error = ref('');
const input = ref('');
const progress = computed(() => scoreProgress(data.value?.levels ?? [], input.value));
async function load() {
  error.value = '';
  try { data.value = await loadVersionedData<RecorderData>('fieldRecorder'); }
  catch (e) { error.value = catalogError(e, '记录员登记奖励加载失败'); }
}
onLoad(() => { void load(); });

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from '@dcloudio/uni-app';
import { shareCard, shareTimeline } from '../../shared/weixin-share';
const shareOptions = { path: '/pages/field/recorder', title: '记录员登记奖励' };
onShareAppMessage(() => shareCard(shareOptions));
onShareTimeline(() => shareTimeline(shareOptions));
// #endif
</script>

<template>
  <WikiShell active="/guides/recorder/">
    <view class="field-guide">
      <h1 class="fg-title">记录员登记奖励</h1>
      <view v-if="error" class="fg-card">
        <text class="fg-text">{{ error }}</text>
        <WikiButton class="fg-pill" @click="load">重试</WikiButton>
      </view>
      <text v-else-if="!data" class="fg-muted">正在读取记录员登记奖励…</text>
      <template v-else>
        <view class="fg-card">
          <view class="fg-row">
            <text class="fg-heading">游戏内收藏分数</text>
            <WikiButton v-if="input" class="fg-pill" @click="input = ''">清空</WikiButton>
          </view>
          <input class="fg-input" :value="input" inputmode="numeric" placeholder="输入当前分数，如 760" aria-label="游戏内收藏分数" @input="input = $event.detail.value" />
          <text class="fg-muted">分数仅用于本次查询。手账记录不参与计算，领取状态以游戏为准。</text>
          <view v-if="progress" class="fg-list" aria-live="polite">
            <view class="fg-row">
              <text class="fg-heading">{{ progress.current.level }} 级 · {{ progress.current.title }}</text>
              <text class="fg-number">{{ progress.next ? `还差 ${progress.gap} 分` : '已达到最高等级' }}</text>
            </view>
            <view class="track"><view class="fill" :style="{ width: progress.percent + '%' }" /></view>
            <view v-if="progress.next" class="fg-note">
              <text class="fg-text">下一级 · {{ progress.next.level }} 级 · {{ progress.next.threshold }} 分</text>
              <text class="fg-text">{{ rewardText(progress.next.rewards) }}</text>
            </view>
          </view>
          <text v-else-if="input.trim()" class="fg-note" role="alert">请输入 0 或正整数，不含空格、逗号和小数点。</text>
        </view>
        <view class="fg-card">
          <view class="fg-row"><text class="fg-heading">等级与称号</text><text class="fg-muted">共 {{ data.levels.length }} 级</text></view>
          <view v-for="rank in data.levels" :key="rank.level" class="milestone" :class="{ 'at-rank': progress && progress.current.level === rank.level }">
            <view class="fg-row">
              <text class="rank">{{ rank.level }} 级 · {{ rank.title }}</text>
              <text class="fg-number">{{ rank.threshold === null ? '初始等级' : rank.threshold + ' 分' }}</text>
            </view>
            <text v-if="rank.rewards.length" class="fg-muted">{{ rewardText(rank.rewards) }}</text>
          </view>
        </view>
      </template>
    </view>
  </WikiShell>
</template>

<style scoped>
@import './field-guide.css';
.track { background: var(--line-soft); height: 8px; border-radius: 8px; overflow: hidden; }
.fill { height: 100%; background: var(--green-dark); border-radius: inherit; }
.milestone { border-top: 1px solid var(--line-soft); padding: 10px 0 2px; }
.milestone .fg-muted { margin-top: 4px; }
.milestone.at-rank { border-radius: 12px; background: var(--paper-soft); padding: 12px; }
.rank { font-weight: 700; }
</style>
