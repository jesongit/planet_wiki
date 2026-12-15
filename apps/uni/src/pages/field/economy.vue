<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import WikiShell from '../../components/WikiShell.vue';
import WikiButton from '../../components/WikiButton.vue';
import WikiLink from '../../components/WikiLink.vue';
import { loadVersionedData } from './data';
import { loadListData } from '../../shared/data';
import { findSection, fishRows, matching, type Economy, type Named, type Section } from './lib/economy';

const data = shallowRef<Economy>();
const creatures = shallowRef<Named[]>();
const failed = ref(false);
const fishLoading = ref(false);
const fishFailed = ref(false);
const section = ref<Section>('currency');
const tabs = [{ key: 'currency', label: '货币与道具' }, { key: 'wardrobe', label: '友邻服饰' }, { key: 'fish', label: '鱼类售价' }] as const;
const term = ref('');
const limit = ref(12);
let initialId = '';
const currencies = computed(() => matching(data.value?.currencies ?? [], term.value));
const wardrobe = computed(() => data.value?.wardrobe.items.map(item => ({ id: item.itemId, name: item.name, price: item.price })) ?? []);
const fish = computed(() => data.value ? fishRows(data.value, creatures.value ?? []) : []);
const priced = computed(() => matching(section.value === 'fish' ? fish.value : wardrobe.value, term.value));
const count = computed(() => section.value === 'currency' ? currencies.value.length : priced.value.length);
async function names() {
  if (creatures.value || fishLoading.value) return;
  fishLoading.value = true;
  fishFailed.value = false;
  try { creatures.value = await loadListData<Named[]>('creatures'); }
  catch { fishFailed.value = true; }
  finally { fishLoading.value = false; }
}
function search(value: string) { term.value = value; limit.value = 12; }
function select(key: Section, query = '') {
  section.value = key;
  search(query);
  if (key === 'fish') void names();
}
async function load() {
  failed.value = false;
  try {
    data.value = await loadVersionedData<Economy>('fieldEconomy');
    select(findSection(data.value, initialId) ?? 'currency', initialId);
  } catch { failed.value = true; }
}
onLoad(options => {
  initialId = /^\d{1,15}$/.test(String(options?.id)) ? String(options?.id) : '';
  void load();
});
// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from '@dcloudio/uni-app';
import { shareCard, shareTimeline } from '../../shared/weixin-share';
function shareOptions() {
  const id = data.value && findSection(data.value, term.value) === section.value ? term.value : undefined;
  return { path: '/pages/field/economy', title: '货币与兑换道具', query: { id } };
}
onShareAppMessage(() => shareCard(shareOptions()));
onShareTimeline(() => shareTimeline(shareOptions()));
// #endif
</script>

<template>
  <WikiShell active="/guides/economy/">
    <view class="field-guide">
      <view class="fg-row">
        <h1 class="fg-title">货币与兑换道具</h1>
        <view class="fg-pills">
          <WikiLink class="fg-link" href="/shop/">格连商店</WikiLink>
          <WikiLink class="fg-link" href="/creatures/">生物图鉴</WikiLink>
        </view>
      </view>
      <view v-if="!data" class="fg-card" role="status">
        {{ failed ? '未能读取兑换资料' : '正在读取兑换资料…' }}
        <WikiButton v-if="failed" class="fg-pill" @click="load">重新加载</WikiButton>
      </view>
      <template v-else>
        <view class="fg-card">
          <view class="fg-pills">
            <WikiButton v-for="tab in tabs" :key="tab.key" class="fg-pill" :class="{ 'is-active': section === tab.key }" @click="select(tab.key)">{{ tab.label }}</WikiButton>
          </view>
          <input class="fg-input" :value="term" placeholder="输入名称或完整物品 ID" aria-label="按名称或完整物品 ID 查询" @input="search($event.detail.value)" />
          <view class="fg-row"><text class="fg-muted" aria-live="polite">共 {{ count }} 项</text><WikiButton v-if="term" class="fg-pill" @click="search('')">清空查询</WikiButton></view>
          <view v-if="section === 'fish'" class="fg-note">格连商店的单条鱼基础售价，单位为碎钱。实际卖价可能受加成影响。</view>
          <view v-else-if="section === 'wardrobe'" class="fg-note">友邻衣橱的配置报价，实际在售以游戏内为准。服饰币不足时可用等量碎钱换购。</view>
          <view v-else class="fg-muted">限时道具的开放时间以游戏内为准。</view>
        </view>
        <view v-if="section === 'fish' && (fishLoading || fishFailed)" class="fg-row fg-card" role="status">
          {{ fishFailed ? '未能读取鱼名，可先按 ID 查价。' : '正在匹配鱼名…' }}
          <WikiButton v-if="fishFailed" class="fg-pill" @click="names">重新加载鱼名</WikiButton>
        </view>
        <view v-if="!count" class="fg-card">当前分类未找到匹配项，试试其他名称或切换分类。</view>
        <view v-else-if="section === 'currency'" class="fg-grid">
          <view v-for="row in currencies.slice(0, limit)" :key="row.id" class="fg-card">
            <view class="fg-row"><strong class="fg-heading">{{ row.name }}</strong><text class="fg-muted">#{{ row.id }}</text></view>
            <text class="fg-muted desc">{{ row.desc }}</text>
            <view><strong>获取　</strong>{{ row.sources.join('、') || '途径待补充' }}</view>
            <view><strong>用途　</strong>{{ row.uses.join('、') || '用途待补充' }}</view>
            <WikiButton v-if="row.id === data.wardrobe.currencyId" class="fg-pill" @click="select('wardrobe')">查服饰报价</WikiButton>
            <WikiButton v-else-if="row.id === 200002" class="fg-pill" @click="select('fish')">查鱼类售价</WikiButton>
            <WikiLink v-else-if="row.id >= 200015 && row.id <= 200018" href="/guides/voyage/" class="fg-link">查套装兑换</WikiLink>
          </view>
        </view>
        <view v-else class="fg-card">
          <view v-for="item in priced.slice(0, limit)" :key="item.id" class="fg-row quote">
            <view>
              <WikiLink v-if="section === 'fish'" class="fg-link" :href="'/creatures/' + item.id + '/'">{{ item.name }}</WikiLink>
              <strong v-else>{{ item.name }}</strong>
              <view class="fg-muted">#{{ item.id }}</view>
            </view>
            <view><text class="fg-number">{{ item.price }}</text> {{ section === 'fish' ? '碎钱' : '友邻服饰币' }}</view>
          </view>
        </view>
        <WikiButton v-if="limit < count" class="fg-pill" @click="limit += 24">显示更多（还有 {{ count - limit }} 项）</WikiButton>
      </template>
    </view>
  </WikiShell>
</template>
<style scoped>
@import './field-guide.css';
.desc { white-space: pre-line; }
.quote + .quote { border-top: 1px solid var(--line-soft); padding-top: 10px; }
</style>
