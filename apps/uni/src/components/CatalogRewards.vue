<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue';
import WikiButton from './WikiButton.vue';
import WikiIcon from './WikiIcon.vue';
import WikiImage from './WikiImage.vue';
import { asset } from '../shared/assets';
import { catalogError, loadVersionedData } from '../shared/data';
import { collectionProgress, type HomeData } from '../shared/home';
import { rewardGroups, rewardProgress, type RecorderData, type RewardKind, type RewardSeason } from '../shared/catalog-rewards';

defineOptions({ options: { virtualHost: true } });
const props = defineProps<{ kind: RewardKind }>();
const open = ref(false);
const selected = ref(0);
const error = ref('');
const pending = ref(false);
const groups = shallowRef<ReturnType<typeof rewardGroups>>([]);
const progress = computed(() => groups.value.map(group => rewardProgress(group, collectionProgress(group.counter))));
const current = computed(() => progress.value[selected.value]);
function step(delta: number) {
  const count = progress.value.length;
  if (count > 1) selected.value = (selected.value + count + delta) % count;
}
async function load() {
  if (props.kind === 'materials' || groups.value.length || pending.value) return;
  pending.value = true;
  error.value = '';
  try {
    const [data, home, season] = await Promise.all([
      loadVersionedData<RecorderData>('fieldRecorder'),
      loadVersionedData<HomeData>('home'),
      props.kind === 'creatures' ? loadVersionedData<RewardSeason>('fieldSeason') : undefined,
    ]);
    const rows = rewardGroups(props.kind, data, home.codexHubEntries, season);
    if (!rows.length || rows.some(row => !row.counter.total || !row.milestones.length)) {
      error.value = '暂时无法匹配图鉴奖励';
    } else groups.value = rows;
  } catch (e) { error.value = catalogError(e, '图鉴奖励加载失败'); }
  finally { pending.value = false; }
}
onMounted(load);
</script>

<template>
  <view v-if="kind !== 'materials'" class="catalog-rewards">
    <view v-if="error" role="alert" class="reward-notice">{{ error }}<WikiButton class="filter-quick-link" @click="load">重试</WikiButton></view>
    <view v-else-if="!current" role="status" class="reward-notice">正在读取图鉴奖励…</view>
    <template v-else>
      <view class="reward-banner" :class="{ 'has-groups': progress.length > 1 }">
        <WikiButton v-if="progress.length > 1" class="reward-arrow" title="上一组图鉴奖励" @click="step(-1)">‹</WikiButton>
        <WikiButton class="reward-toggle" :aria-expanded="open" :title="`${open ? '收起' : '展开'}图鉴奖励 · ${current.title}已标记 ${current.marked} 种，${current.next ? '下一档' : '图鉴共'} ${current.target} 种`"
          @click="open = !open">
          <view class="reward-count" aria-live="polite">
            <WikiImage v-if="current.symbol" :src="asset(current.symbol)" class="reward-symbol reward-animal" alt="" mode="aspectFit" />
            <WikiIcon v-else :name="kind" class="reward-symbol" />
            <view class="reward-title">
              <text class="reward-label">{{ current.title }}收集度</text>
              <text class="reward-value">{{ current.marked }}/{{ current.target }}</text>
            </view>
            <text class="reward-disclosure" aria-hidden="true">{{ open ? '▴' : '▾' }}</text>
          </view>
          <view class="reward-track" :class="{ 'is-dense': current.rows.length > 6 }" aria-hidden="true">
            <view v-for="row in current.rows" :key="row.threshold" class="reward-part" :style="{ flexGrow: row.gap }">
              <view v-if="row.fill" class="reward-fill" :class="{ 'is-end': row.fill < 100 }" :style="{ width: row.fill + '%' }" />
              <view class="reward-stop" :class="{ 'is-reached': row.reached }" :title="row.threshold + ' 种 · ' + row.label">
                <WikiImage v-if="row.icon" class="reward-image" :src="asset(row.icon)" alt="" mode="aspectFit" />
                <view v-else class="reward-dot" />
                <text v-if="row.reached" class="reward-tick">✓</text>
                <text class="reward-number">{{ row.threshold }}</text>
              </view>
            </view>
          </view>
        </WikiButton>
        <WikiButton v-if="progress.length > 1" class="reward-arrow" title="下一组图鉴奖励" @click="step(1)">›</WikiButton>
      </view>
      <view v-if="open" class="rewards-panel">
        <view class="rewards-heading">
          <text>图鉴奖励</text>
          <WikiButton class="filter-quick-link" @click="open = false">收起奖励 ▴</WikiButton>
        </view>
        <view class="rewards-groups">
          <view v-for="group in progress" :key="group.name" class="rewards-group">
            <view class="rewards-summary">
              <text class="reward-name">{{ group.title }} · {{ group.marked }}/{{ group.counter.total }} 种</text>
              <text v-if="group.next">下一档 {{ group.next.threshold }} 种，还差 {{ group.next.threshold - group.marked }} 种</text>
              <text v-else>已达到所列最高档</text>
            </view>
            <text v-if="group.seasonal" class="wiki-muted">仅统计沐雪季万象生物，不限当前生态季节。</text>
            <view v-for="row in group.rows" :key="row.threshold" class="reward-row" :class="{ 'reward-next': group.next?.threshold === row.threshold }">
              <text>{{ row.threshold }} 种</text>
              <view class="reward-detail">
                <WikiImage v-if="row.icon" class="reward-thumb" :src="asset(row.icon)" alt="" mode="aspectFit" />
                <text>{{ row.label }}</text>
              </view>
              <text v-if="row.reached" class="tag tag-green">已达标</text>
              <text v-else-if="group.next?.threshold === row.threshold" class="tag tag-gold">下一档</text>
              <text v-else class="wiki-muted">未达标</text>
            </view>
          </view>
        </view>
        <text class="wiki-muted">仅列已核实档位。进度按手账标记统计，实际收集度与领奖以游戏为准。</text>
      </view>
    </template>
  </view>
</template>

<style scoped>
.catalog-rewards { min-width: 0; width: 100%; margin: 0 0 12px; color: var(--ink); font-size: 13px; line-height: 1.5; text-align: left; }
.reward-notice, .reward-banner { display: flex; align-items: center; min-height: 64px; border-radius: 16px; }
.reward-notice { gap: 8px; color: var(--ink-2); justify-content: center; background: var(--paper-soft); }
.reward-banner { background: #504a41; color: #fff7d9; padding: 0 6px; }
.reward-banner .reward-arrow, .reward-banner .reward-toggle { display: flex; align-items: center; box-sizing: border-box; background: transparent; color: inherit; border: none; border-radius: 12px; margin: 0; padding: 0; font: inherit; line-height: 1.25; cursor: pointer; }
.reward-arrow::after, .reward-toggle::after { border: 0; }
.reward-banner .reward-arrow { flex: none; width: 36px; height: 48px; justify-content: center; font-size: 28px; }
.reward-banner .reward-toggle { min-width: 0; flex: 1; padding: 0 20px 0 12px; gap: 20px; min-height: 64px; text-align: left; overflow: visible; }
.reward-arrow:active, .reward-toggle:active { background: rgba(255,255,255,.08); }
.reward-arrow:focus-visible, .reward-toggle:focus-visible { outline: 2px solid #ffdc61; outline-offset: -2px; }
.reward-count, .reward-title { display: flex; align-items: center; gap: 10px; font-size: 14px; font-weight: 700; white-space: nowrap; }
.reward-title { flex-direction: column; align-items: flex-start; gap: 1px; }
.reward-label, .reward-value { white-space: nowrap; }
.reward-symbol { width: 26px; height: 26px; color: #c8bea7; }
.reward-value { font-size: 17px; font-variant-numeric: tabular-nums; }
.reward-disclosure { font-size: 12px; color: #e8ddbf; }
.reward-track { flex: 1; min-width: 0; display: flex; height: 15px; border-radius: 99px; margin: 15px 0 32px; background: #302e2a; }
.reward-part { position: relative; flex-basis: 0; height: 100%; min-width: 34px; }
.reward-animal { opacity: .68; object-fit: contain; }
.reward-fill { height: 100%; background: repeating-linear-gradient(-45deg,#f7cc49 0,#f7cc49 10px,#ffed83 10px,#ffed83 20px); }
.reward-part:first-child .reward-fill { border-radius: 99px 0 0 99px; }
.reward-part:last-child .reward-fill, .reward-fill.is-end { border-top-right-radius: 99px; border-bottom-right-radius: 99px; }
.reward-stop { position: absolute; right: 0; top: 50%; width: 34px; height: 34px; transform: translate(50%,-50%); background: #302e2a; border-radius: 50%; display: flex; align-items: center; justify-content: center; z-index: 1; }
.reward-image { width: 100%; height: 100%; object-fit: contain; filter: grayscale(1) contrast(.72) brightness(.98); }
.reward-dot { width: 9px; height: 9px; border-radius: 50%; background: currentColor; }
.reward-number { position: absolute; top: 100%; left: 50%; transform: translateX(-50%); color: #e3dcca; font-size: 12px; line-height: 16px; font-weight: 700; }
.is-reached { background: #f7ce50; }
.is-reached .reward-image { filter: none; }
.is-reached .reward-number { color: #fff2ad; }
.reward-tick { position: absolute; right: -2px; bottom: -1px; border: 1px solid #624610; background: #ffeb75; color: #534014; border-radius: 50%; font-size: 11px; font-weight: 900; line-height: 13px; width: 13px; text-align: center; }
.rewards-panel { margin-top: 6px; padding: 12px; border: 1px solid var(--line-soft); border-radius: 16px; background: var(--paper-card); }
.rewards-heading, .rewards-summary { display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; justify-content: space-between; }
.rewards-heading, .reward-name { font-weight: 700; font-size: 14px; }
.rewards-groups { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px 20px; margin: 8px 0; }
.rewards-summary { background: var(--paper-soft); border-radius: 10px; padding: 7px 10px; }
.reward-row { display: grid; grid-template-columns: 3.3em minmax(0, 1fr) auto; gap: 6px; align-items: center; border-bottom: 1px solid var(--line-soft); padding: 6px 0; overflow-wrap: anywhere; }
.reward-detail { display: flex; align-items: center; gap: 5px; min-width: 0; }
.reward-thumb { flex: none; width: 24px; height: 24px; object-fit: contain; }
.reward-next { color: var(--green-dark); font-weight: 700; }
@media (min-width: 761px) {
  .has-groups + .rewards-panel .rewards-groups { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 640px) {
  .reward-banner .reward-toggle { flex-direction: column; align-items: stretch; padding: 8px 11px 0 4px; gap: 0; }
  .reward-count, .reward-title { flex-direction: row; gap: 7px; align-items: center; font-size: 13px; }
  .reward-symbol { width: 20px; height: 20px; }
  .reward-value { font-size: 15px; }
  .reward-disclosure { margin-left: auto; }
  .reward-track { flex: none; height: 12px; margin: 11px 0 28px; }
  .reward-part { min-width: 28px; }
  .reward-stop { width: 28px; height: 28px; }
  .is-dense .reward-stop { width: 23px; height: 23px; }
  .reward-number { font-size: 11px; }
  .reward-banner .reward-arrow { width: 32px; height: 60px; }
}
@media (max-width: 360px) {
  .has-groups .reward-symbol { display: none; }
  .has-groups .reward-count, .has-groups .reward-title { gap: 5px; }
  .is-dense .reward-part { min-width: min(25px, 10%); }
  .is-dense .reward-stop { width: 20px; height: 20px; }
  .reward-tick { font-size: 10px; width: 11px; line-height: 11px; }
  .rewards-panel { padding: 8px; }
  .reward-row { font-size: 12px; gap: 4px; }
}
</style>
