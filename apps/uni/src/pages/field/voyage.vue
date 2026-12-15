<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import WikiShell from '../../components/WikiShell.vue';
import WikiLink from '../../components/WikiLink.vue';
import WikiButton from '../../components/WikiButton.vue';
import { loadVersionedData } from './data';
import { isCollected } from '../../shared/journal';
import { pageOptions } from '../../shared/routes';
import { exchangePlan, markedMembers, type Voyage } from './lib/voyage';

const data = shallowRef<Voyage>();
const failed = ref(false);
const chosen = ref(0);
const message = ref('');
const selections = ref<Record<number, Set<number>>>({});
const pool = computed(() => data.value?.pools.find(entry => entry.poolId === chosen.value) ?? data.value?.pools[0]);
const selected = computed(() => selections.value[pool.value?.poolId ?? 0] ?? new Set<number>());
const plan = computed(() => {
  if (!pool.value) return;
  const result = exchangePlan(pool.value, selected.value);
  return { ...result, members: result.members.map(item => ({ ...item, owned: selected.value.has(item.memberId) })) };
});

function choose(id: number) {
  chosen.value = id;
  message.value = '';
}
function update(ids: Set<number>, hint = '') {
  if (pool.value) selections.value[pool.value.poolId] = ids;
  message.value = hint;
}
function clearSelection() {
  update(new Set());
}
function toggle(id: number) {
  const ids = new Set(selected.value);
  if (ids.has(id)) ids.delete(id);
  else ids.add(id);
  update(ids);
}
function importMarks() {
  if (!pool.value) return;
  const marked = markedMembers(pool.value, isCollected);
  const ids = new Set([...selected.value, ...marked]);
  update(ids, marked.length ? `手账已标记 ${marked.length} 件，本次新增勾选 ${ids.size - selected.value.size} 件。` : '手账中未找到本套装的标记，已保留手动勾选。');
}
async function load() {
  failed.value = false;
  try {
    const value = await loadVersionedData<Voyage>('fieldVoyage');
    if (!value?.pools?.length) throw new Error('Missing exchange data');
    data.value = value;
  } catch { failed.value = true; }
}
onLoad(options => {
  chosen.value = Number(pageOptions(options).pool) || 0;
  void load();
});

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from '@dcloudio/uni-app';
import { shareCard, shareTimeline } from '../../shared/weixin-share';
const shareOptions = () => ({ path: '/pages/field/voyage', title: '星海唤舟 · 套装兑换', query: { pool: pool.value?.poolId } });
onShareAppMessage(() => shareCard(shareOptions()));
onShareTimeline(() => shareTimeline(shareOptions()));
// #endif
</script>

<template>
  <WikiShell active="/guides/voyage/">
    <view class="field-guide">
      <view class="fg-row">
        <h1 class="fg-title">星海唤舟</h1>
        <view v-if="pool" class="fg-pills">
          <WikiLink class="fg-link" :href="'/' + pool.kind + '/sets/'">{{ pool.kind === 'appearance' ? '服饰' : '家具' }}套装</WikiLink>
        </view>
      </view>
      <p class="fg-subtitle">勾选已有单品，计算补齐套装还需多少兑换道具。</p>
      <view v-if="failed" class="fg-card fg-row">
        <text role="alert">兑换资料加载失败</text>
        <WikiButton class="fg-pill" @click="load">重新加载</WikiButton>
      </view>
      <template v-else-if="data && pool && plan">
        <view class="fg-card fg-list">
          <view class="fg-pills">
            <WikiButton v-for="item in data.pools" :key="item.poolId" class="fg-pill"
              :class="{ 'is-active': pool.poolId === item.poolId }" :aria-pressed="pool.poolId === item.poolId"
              @click="choose(item.poolId)">{{ item.name }}</WikiButton>
          </view>
          <view class="fg-row">
            <h2 class="fg-heading">{{ pool.name }} · {{ pool.kind === 'appearance' ? '服饰' : '家具' }}</h2>
            <WikiLink class="fg-link" :href="'/' + pool.kind + '/sets/' + pool.setId + '/'">查看套装图鉴</WikiLink>
          </view>
          <view class="fg-note" role="status" aria-live="polite">
            <view class="fg-row">
              <text>按未勾选的 {{ plan.count }} 件计算</text>
              <text class="fg-number">{{ plan.cost }} {{ pool.currencyName }}</text>
            </view>
            <view class="fg-muted">整套 {{ plan.members.length }} 件共 {{ pool.setCost }} {{ pool.currencyName }}，不含其他兑换物。</view>
          </view>
          <view class="fg-row">
            <WikiButton v-if="plan.canImport" class="fg-pill" @click="importMarks">导入手账已标记项</WikiButton>
            <text v-else class="fg-muted">本套装请手动勾选</text>
            <WikiButton class="fg-pill" :disabled="plan.count === plan.members.length" @click="clearSelection">清空本套勾选</WikiButton>
          </view>
          <text v-if="message" class="fg-text" role="status">{{ message }}</text>
          <text class="fg-muted">勾选仅在本页有效，不改写手账。未标记的单品请自行核对。</text>
          <view class="fg-grid">
            <WikiButton v-for="item in plan.members" :key="item.row" class="member" :class="{ 'is-owned': item.owned }"
              :aria-pressed="item.owned" :title="(item.owned ? '取消勾选' : '标为已拥有') + (item.memberName || item.name)"
              @click="toggle(item.memberId)">
              <text class="tick" aria-hidden="true">{{ item.owned ? '✓' : '' }}</text>
              <text class="member-name">{{ item.memberName || item.name }}<text v-if="item.memberName" class="fg-muted mapped">兑换 {{ item.name }} 解锁</text></text>
              <text class="cost">{{ item.price }}</text>
            </WikiButton>
          </view>
        </view>
        <view class="fg-card fg-list">
          <h2 class="fg-heading">池内其他兑换物 · {{ plan.other.length }} 项</h2>
          <view v-for="item in plan.other" :key="item.row" class="fg-row fg-text">
            <text>{{ item.name }} ×{{ item.qty }}</text><text>{{ item.price }} {{ pool.currencyName }}</text>
          </view>
          <text class="fg-text">整池各兑换一次，共 {{ pool.poolCost }} {{ pool.currencyName }}。</text>
          <text class="fg-muted">以上为兑换配置，实际开放时间和可兑换次数请以游戏内为准。</text>
          <WikiLink href="/guides/economy/" class="fg-link">查看货币与兑换道具</WikiLink>
        </view>
      </template>
      <text v-else class="fg-muted" role="status">正在加载兑换资料…</text>
    </view>
  </WikiShell>
</template>

<style scoped>
@import './field-guide.css';
.member { display: flex; width: 100%; min-width: 0; align-items: center; gap: 10px; box-sizing: border-box; padding: 11px 12px; margin: 0; border-radius: 12px; border: 1px solid var(--line-soft); background: transparent; color: var(--ink); font: inherit; font-size: .92rem; line-height: 1.5; text-align: left; white-space: normal; cursor: pointer; }
.member::after { border: none; }
.member.is-owned { background: var(--green-soft); border-color: currentColor; }
.member-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.mapped { display: block; }
.tick { box-sizing: border-box; flex-shrink: 0; width: 20px; height: 20px; line-height: 18px; border: 1px solid currentColor; border-radius: 6px; text-align: center; font-weight: 800; }
.cost { font-variant-numeric: tabular-nums; font-weight: 700; }
</style>
