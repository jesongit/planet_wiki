<script setup lang="ts">
import { formatCookingPrice, formatCookingProfit } from "../../../../src/lib/cooking-value";

defineOptions({ options: { virtualHost: true } });
defineProps<{
  estimate?: { cost?: number; price?: number; profit?: number; profitRate?: number; coinsPerStamina?: number };
  cooking?: boolean; star?: number; unavailable?: boolean;
}>();
const amount = (value?: number) => value === undefined ? "—" : formatCookingPrice(value);
</script>

<template>
  <view class="craft-metrics" :class="{ 'with-stamina': cooking }" :aria-label="cooking ? '按' + star + '星熟练度估算' : '家具估价'">
    <view class="craft-stat"><text>售价</text><strong>{{ amount(estimate?.price) }}</strong></view>
    <view v-if="unavailable" class="not-craftable">不可制作</view>
    <template v-else>
      <view class="craft-stat"><text>成本</text><strong>{{ amount(estimate?.cost) }}</strong></view>
      <view class="craft-stat"><text>利润</text>
        <strong :class="estimate?.profit != null && (estimate.profit < 0 ? 'loss' : 'gain')">{{ estimate?.profit == null ? '—' : formatCookingProfit(estimate.profit) }}</strong>
      </view>
      <view class="craft-stat"><text>利润率</text>
        <strong :class="estimate?.profitRate != null && (estimate.profitRate < 0 ? 'loss' : 'gain')">{{ estimate?.profitRate == null ? '—' : amount(estimate.profitRate * 100) + '%' }}</strong>
      </view>
    </template>
    <view v-if="cooking" class="craft-stat"><text>每点力气</text><strong>{{ amount(estimate?.coinsPerStamina) }}</strong></view>
  </view>
</template>

<style scoped>
.craft-metrics {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); align-items: center;
  border-radius: 12px; padding: 7px 0; background: var(--paper-soft); color: var(--ink-2);
  font-size: 12px; line-height: 1.45; text-align: center; font-variant-numeric: tabular-nums;
}
.craft-metrics.with-stamina { grid-template-columns: repeat(5, minmax(0, 1fr)); }
.craft-stat { display: flex; flex-direction: column; overflow-wrap: anywhere; }
.craft-stat + .craft-stat, .not-craftable { border-left: 1px solid var(--line-soft); }
.not-craftable { grid-column: 2 / -1; }
.craft-stat strong { color: var(--ink); font-size: 15px; }
.craft-stat .gain { color: var(--green-dark); }
.craft-stat .loss { color: var(--coral-ink); }
@media (max-width: 420px) {
  .craft-metrics { font-size: 11px; }
  .craft-stat strong { font-size: 13px; }
}
@media (max-width: 360px) {
  .with-stamina .craft-stat strong { font-size: 11px; }
}
</style>
