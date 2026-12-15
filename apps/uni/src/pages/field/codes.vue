<script setup lang="ts">
import { ref, shallowRef } from 'vue';
import { onHide, onLoad, onShow, onUnload } from '@dcloudio/uni-app';
import WikiShell from '../../components/WikiShell.vue';
import WikiButton from '../../components/WikiButton.vue';
import WikiLink from '../../components/WikiLink.vue';
import { loadVersionedData } from './data';
import { canCopy, remaining, beijing, type Guide, type Offer } from './lib/codes';

let canOpenSources = false;
// #ifdef H5
canOpenSources = true;
// #endif
const data = shallowRef<Guide>();
const failed = ref(false);
const now = ref(Date.now());
const message = ref('');
let timer: ReturnType<typeof setTimeout> | undefined;
function stop() {
  clearTimeout(timer);
  timer = undefined;
}
function refresh() {
  stop();
  now.value = Date.now();
  timer = setTimeout(refresh, 1000 - now.value % 1000);
}
async function load() {
  failed.value = false;
  try { data.value = await loadVersionedData<Guide>('fieldCodes'); }
  catch { failed.value = true; }
}
function copy(offer: Offer) {
  now.value = Date.now();
  if (!canCopy(offer, now.value)) return;
  message.value = '';
  uni.setClipboardData({
    data: offer.code,
    success: () => { message.value = '已复制，请在游戏内粘贴。'; },
    fail: () => { message.value = '复制失败，请手动选取上方兑换码。'; },
  });
}
onLoad(() => { void load(); });
onShow(() => { message.value = ''; refresh(); });
onHide(stop);
onUnload(stop);
// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from '@dcloudio/uni-app';
import { shareCard, shareTimeline } from '../../shared/weixin-share';
const shareOptions = { path: '/pages/field/codes', title: '福利领取指南' };
onShareAppMessage(() => shareCard(shareOptions));
onShareTimeline(() => shareTimeline(shareOptions));
// #endif
</script>

<template>
  <WikiShell active="/guides/codes/">
    <view class="field-guide">
      <view class="fg-row">
        <h1 class="fg-title">福利领取指南</h1>
        <view class="fg-pills"><WikiLink href="/guides/" class="fg-link">玩法指南</WikiLink></view>
      </view>
      <view v-if="!data" class="fg-card" role="status">
        {{ failed ? '未能读取福利公告' : '正在读取福利公告…' }}
        <WikiButton v-if="failed" class="fg-pill" @click="load">重新加载</WikiButton>
      </view>
      <template v-else>
        <view class="fg-card">
          <view class="fg-heading">在游戏中领取</view>
          <view class="fg-note">{{ data.steps.join(' → ') }}</view>
          <text>粘贴兑换码并确认，再查看游戏内飞件。领取资格和结果以游戏提示为准。</text>
          <text class="fg-muted">{{ data.region }}。{{ data.timeNote }}，倒计时依设备时钟计算。</text>
        </view>
        <view v-for="offer in data.offers" :key="offer.source" class="fg-card">
          <view class="fg-row"><strong class="fg-heading">{{ offer.title }}</strong><text class="clock">{{ remaining(offer.expiresAt, now) }}</text></view>
          <view class="fg-number">{{ offer.reward }}</view>
          <view class="fg-muted">截止时间　{{ beijing(offer.expiresAt) }}（北京时间）</view>
          <view v-if="canCopy(offer, now)" class="fg-list">
            <view class="fg-row fg-note">
              <text class="code" selectable user-select>{{ offer.code }}</text>
              <WikiButton class="fg-pill is-active" @click="copy(offer)">复制兑换码</WikiButton>
            </view>
            <text v-if="message" role="status" class="fg-muted">{{ message }}</text>
          </view>
          <view v-else class="fg-note">此项已停止提供复制，仅保留公告记录。</view>
          <view v-if="canOpenSources" class="fg-pills">
            <WikiLink class="fg-link" :href="offer.source" target="_blank" rel="noopener noreferrer">星布谷地官方视频简介</WikiLink>
            <WikiLink class="fg-link" :href="offer.deadlineSource" target="_blank" rel="noopener noreferrer">截止时间据 17173 报道</WikiLink>
          </view>
          <template v-else>
            <view class="fg-muted">来源　哔哩哔哩「星布谷地」官方视频简介</view>
            <text class="fg-muted" selectable user-select>{{ offer.source }}</text>
            <view class="fg-muted">截止时间据 17173 报道</view>
            <text class="fg-muted" selectable user-select>{{ offer.deadlineSource }}</text>
          </template>
        </view>
      </template>
    </view>
  </WikiShell>
</template>
<style scoped>
@import './field-guide.css';
.clock { color: var(--green-dark); font-variant-numeric: tabular-nums; font-weight: 700; }
.code { font-weight: 800; font-size: 18px; letter-spacing: .05em; user-select: text; }
</style>
