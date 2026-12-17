<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue';
import WikiButton from './WikiButton.vue';
import WikiImage from './WikiImage.vue';
import { asset } from '../shared/assets';
import { catalogError, loadVersionedData } from '../shared/data';
import { collectionProgress, type HomeData } from '../shared/home';
import { rewardGroups, rewardProgress, type RecorderData, type RewardKind, type RewardSeason } from '../shared/catalog-rewards';

defineOptions({ options: { virtualHost: true } });
const props = defineProps<{ kind: RewardKind }>();
const open = ref(false);
const selected = ref(0);
const picked = ref<{ name: string; threshold: number } | null>(null);
const error = ref('');
const pending = ref(false);
const groups = shallowRef<ReturnType<typeof rewardGroups>>([]);
const star = asset('official/star-brown.png');
const progress = computed(() => groups.value.map((group, index) => {
  const bar = rewardProgress(group, collectionProgress(group.counter));
  const detail = picked.value?.name === group.name ? bar.rows.find(row => row.threshold === picked.value?.threshold) : undefined;
  return { ...bar, index, detail };
}));
const current = computed(() => progress.value[selected.value]);
const multiple = computed(() => progress.value.length > 1);
const visible = computed(() => open.value ? progress.value : progress.value.slice(selected.value, selected.value + 1));
function step(delta: number) {
  if (!multiple.value || open.value) return;
  const count = progress.value.length;
  selected.value = (selected.value + count + delta) % count;
  picked.value = null;
}
function inspect(name: string, threshold: number) {
  picked.value = picked.value?.name === name && picked.value.threshold === threshold ? null : { name, threshold };
}
function toggle(index: number) {
  const group = progress.value[index];
  if (!group) return;
  if (multiple.value) {
    selected.value = index;
    open.value = !open.value;
    picked.value = null;
  } else {
    const row = group.next ?? group.rows[group.rows.length - 1];
    picked.value = group.detail ? null : { name: group.name, threshold: row.threshold };
  }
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
  <view v-if="kind !== 'materials'" class="catalog-rewards" :class="{ 'has-groups': multiple, 'is-open': open }">
    <view v-if="error" role="alert" class="reward-notice">{{ error }}<WikiButton class="filter-quick-link" @click="load">重试</WikiButton></view>
    <view v-else-if="!current" role="status" class="reward-notice">正在读取图鉴奖励…</view>
    <template v-else>
      <view v-for="group in visible" :key="group.name" class="reward-group">
        <view class="reward-banner">
          <WikiButton v-if="multiple && !open" class="reward-arrow" title="上一组图鉴奖励" @click="step(-1)">‹</WikiButton>
          <view class="reward-body">
            <WikiButton class="reward-toggle" :aria-expanded="multiple ? open : !!group.detail"
              :title="`${multiple ? (open ? '收起到' : '展开全部图鉴奖励 · ') : (group.detail ? '收起奖励 · ' : '查看奖励 · ')}${group.title}，已标记 ${group.marked}/${group.counter.total} 种`"
              @click="toggle(group.index)">
              <view class="reward-count" aria-live="polite">
                <WikiImage :src="star" class="reward-symbol" style="width:15px;height:15px;flex:none" alt="" mode="aspectFit" />
                <view class="reward-title">
                  <text class="reward-label">{{ group.title }}收集度</text>
                  <text class="reward-value">{{ group.marked }}/{{ group.target }}</text>
                </view>
                <text class="reward-disclosure" aria-hidden="true">{{ (multiple ? open : group.detail) ? '▴' : '▾' }}</text>
              </view>
            </WikiButton>
            <view class="reward-track flat-bar" :class="{ 'is-dense': group.rows.length > 6 }">
              <view v-for="row in group.rows" :key="row.threshold" class="reward-part" :style="{ flexGrow: row.gap }">
                <view v-if="row.fill" class="reward-fill flat-bar-fill" :class="{ 'is-end': row.fill < 100 }" :style="{ width: row.fill + '%' }" />
                <WikiButton class="reward-stop" :class="{ 'is-reached': row.reached, 'is-picked': group.detail?.threshold === row.threshold }"
                  :aria-expanded="group.detail?.threshold === row.threshold" :title="`${group.title} ${row.threshold} 种 · ${row.label} · ${row.reached ? '已达标' : '未达标'}`"
                  @click="inspect(group.name, row.threshold)">
                  <view class="reward-medal">
                    <WikiImage v-if="row.icon" class="reward-image" style="width:86%;height:86%;max-width:26px;max-height:26px" :src="asset(row.icon)" alt="" mode="aspectFit" />
                    <text v-else>·</text>
                    <text v-if="row.reached" class="reward-tick">✓</text>
                  </view>
                  <text class="reward-number">{{ row.threshold }}</text>
                </WikiButton>
              </view>
            </view>
          </view>
          <WikiButton v-if="multiple && !open" class="reward-arrow" title="下一组图鉴奖励" @click="step(1)">›</WikiButton>
        </view>
        <view v-if="group.detail" class="reward-detail" role="status">
          <view class="reward-copy">
            <text class="reward-prize">{{ group.detail.threshold }} 种 · {{ group.detail.label }}</text>
            <text>手账 {{ group.marked }}/{{ group.counter.total }} · {{ group.detail.reached ? '已达标' : `还差 ${group.detail.threshold - group.marked} 种` }}</text>
          </view>
          <WikiButton class="reward-close" title="关闭奖励详情" @click="picked = null">×</WikiButton>
        </view>
      </view>
      <text v-if="picked" class="reward-note">实际收集度与领奖以游戏为准。</text>
    </template>
  </view>
</template>

<style scoped>
.catalog-rewards { box-sizing: border-box; min-width: 0; width: 100%; margin: 0 0 12px; padding: 0 9px; border: 1px solid var(--line-soft); border-radius: var(--radius-md); box-shadow: var(--shadow-card); background: var(--paper-card); color: var(--ink); font-size: 13px; line-height: 1.5; text-align: left; }
.reward-group + .reward-group { border-top: 1px dashed var(--line-soft); }
.reward-notice, .reward-banner { display: flex; align-items: center; min-height: 62px; gap: 6px; }
.reward-notice { justify-content: center; color: var(--ink-2); }
.reward-body { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); flex: 1; min-width: 0; min-height: 62px; }
.reward-banner .reward-arrow, .reward-banner .reward-toggle, .reward-part .reward-stop, .reward-detail .reward-close { display: flex; box-sizing: border-box; align-items: center; margin: 0; padding: 0; border: none; background: transparent; color: var(--ink); font: inherit; line-height: 1.25; overflow: visible; cursor: pointer; }
.reward-arrow::after, .reward-toggle::after, .reward-stop::after, .reward-close::after { border: 0; }
.reward-banner .reward-arrow, .reward-detail .reward-close { flex: none; justify-content: center; width: 32px; height: 36px; border-radius: var(--radius-pill); color: var(--ink-2); font-size: 22px; }
.reward-banner .reward-arrow { background: var(--paper-soft); border: 1px solid var(--line-soft); height: 32px; }
.reward-banner .reward-toggle { position: static; grid-area: 1 / 1; justify-self: start; min-width: 0; padding: 0 8px; text-align: left; border-radius: var(--radius-sm); }
.reward-toggle::before { content: ''; position: absolute; inset: 0; }
.reward-arrow:focus-visible, .reward-toggle:focus-visible, .reward-stop:focus-visible, .reward-close:focus-visible { outline: 2px solid var(--green-dark); outline-offset: -1px; }
.reward-count, .reward-title { display: flex; align-items: center; gap: 7px; font-weight: 800; }
.reward-title { flex-direction: column; align-items: flex-start; gap: 2px; }
.reward-label, .reward-value { white-space: nowrap; }
.reward-symbol { width: 15px; height: 15px; object-fit: contain; }
.reward-value { color: var(--ink-2); font-variant-numeric: tabular-nums; font-weight: 700; }
.reward-disclosure { color: var(--ink-2); font-size: 12px; }
/* 轨道空白处由下方整条按钮接收点击，档位按钮单独可点，避免嵌套按钮。 */
.reward-track.flat-bar { grid-area: 1 / 1; align-self: center; position: relative; display: flex; min-width: 0; height: 8px; margin: 0 21px 15px 172px; overflow: visible; pointer-events: none; }
.reward-part { position: relative; min-width: 36px; flex-basis: 0; height: 100%; }
.reward-fill.flat-bar-fill { border-radius: 0; }
.reward-part:first-child .reward-fill { border-radius: 99px 0 0 99px; }
.reward-part:last-child .reward-fill, .reward-fill.is-end { border-top-right-radius: 99px; border-bottom-right-radius: 99px; }
.reward-part .reward-stop { pointer-events: auto; position: absolute; z-index: 1; right: 0; top: 50%; transform: translate(50%, -15px); width: 36px; min-height: 46px; flex-direction: column; border-radius: 10px; }
.reward-medal { position: relative; display: flex; align-items: center; justify-content: center; box-sizing: border-box; width: 30px; height: 30px; border-radius: 50%; border: 1px solid var(--line-soft); background: var(--paper-soft); }
.reward-image { width: 86%; height: 86%; object-fit: contain; filter: grayscale(.7); opacity: .8; }
.reward-number { color: var(--ink-2); font-size: 12px; line-height: 16px; font-weight: 700; white-space: nowrap; }
.is-reached .reward-medal { border-color: var(--yellow); background: var(--paper-card); box-shadow: inset 0 0 0 14px var(--yellow-soft); }
.is-reached .reward-image { filter: none; opacity: 1; }
.is-reached .reward-number { color: var(--green-dark); }
.is-picked .reward-medal { outline: 2px solid var(--green-dark); outline-offset: 1px; }
.reward-tick { position: absolute; right: -3px; bottom: -1px; border-radius: 50%; background: var(--paper-card); box-shadow: 0 0 0 1px var(--green); color: var(--green-dark); font-size: 10px; font-weight: 900; line-height: 12px; width: 12px; text-align: center; }
.reward-detail { display: flex; align-items: center; gap: 6px; margin: 0 0 6px; padding: 1px 4px 1px 10px; border-radius: var(--radius-sm); background: var(--paper-soft); color: var(--ink-2); font-size: 12px; }
.reward-copy { flex: 1; display: flex; flex-wrap: wrap; gap: 0 12px; padding: 5px 0; overflow-wrap: anywhere; }
.reward-prize { color: var(--ink); font-weight: 700; }
.reward-note { display: block; font-size: 11px; color: var(--ink-2); padding: 0 5px 6px; }
@media (max-width: 700px) {
  .catalog-rewards { padding: 0 7px; }
  .reward-banner { gap: 4px; }
  .reward-body { min-height: 78px; }
  .reward-banner .reward-toggle { align-self: start; justify-self: stretch; height: 32px; padding: 2px 5px 0; }
  .reward-count { width: 100%; }
  .reward-title { flex-direction: row; gap: 7px; align-items: center; }
  .reward-disclosure { margin-left: auto; }
  .reward-track.flat-bar { align-self: end; margin: 0 17px 30px 6px; }
  .reward-part { min-width: 30px; }
  .reward-part .reward-stop { width: 30px; transform: translate(50%, -13px); min-height: 42px; }
  .reward-medal { width: 26px; height: 26px; }
  .reward-number { font-size: 11px; }
  .is-dense .reward-part { min-width: min(28px, 10%); }
  .is-dense .reward-stop { width: min(28px, 100%); transform: translate(50%, -11px); }
  .is-dense .reward-medal { width: 22px; height: 22px; }
  .is-dense .reward-tick { width: 10px; line-height: 10px; font-size: 9px; }
}
@media (max-width: 360px) {
  .has-groups .reward-symbol { display: none; }
  .has-groups .reward-count, .has-groups .reward-title { gap: 5px; }
  .is-dense .reward-medal { width: 20px; height: 20px; }
}
</style>
