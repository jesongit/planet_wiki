<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import WikiShell from '../../components/WikiShell.vue';
import WikiLink from '../../components/WikiLink.vue';
import WikiButton from '../../components/WikiButton.vue';
import WikiPager from '../../components/WikiPager.vue';
import IslandResourceTags from '../../components/IslandResourceTags.vue';
import { islandStarHint, type TravelData, type TravelIsland } from '../../shared/starsea';
import { loadVersionedData } from './data';
import { pageOptions } from '../../shared/routes';
import { scrollToAnchor } from '../../shared/links';
import { starseaIslandHref, starseaListPath } from '../../../../../src/lib/starsea-travel';
import { perPage, regionName, searchIslets, type Islets } from './lib/islets';

const data = shallowRef<Islets>();
const failed = ref(false);
const keyword = ref('');
const region = ref('');
const page = ref(1);
const regions = computed(() => ['', ...new Set(data.value?.islands.map(island => island.region))]
  .map(key => ({ key, label: regionName(key) || '全部' })));
const results = computed(() => searchIslets(data.value?.islands ?? [], region.value, keyword.value));
const pages = computed(() => Math.ceil(results.value.length / perPage));
const travel = shallowRef(new Map<number, TravelIsland>());
const rows = computed(() => results.value.slice((page.value - 1) * perPage, page.value * perPage).map(island => {
  const source = travel.value.get(island.id);
  const resources = source?.resources;
  const materials = [...resources?.flowers ?? [], ...resources?.plants ?? [], ...resources?.other ?? []];
  return {
    ...island, area: regionName(island.region), values: island.weights.join(' / '),
    href: starseaIslandHref(island.id), theme: source?.themeRaw,
    creatures: island.creatures.map(item => resources?.creatures?.find(row => row.id === item.id && row.name === item.name)
      ?? { ...item, markKind: 'creatures' as const }),
    resources: island.resources.map(item => materials.find(row => !row.referenceOnly && row.id === item.id && row.name === item.name) ?? item),
  };
}));
watch([region, keyword], () => { page.value = 1; });
function reset() { region.value = ''; keyword.value = ''; }
function changePage(next: number) {
  page.value = next;
  void scrollToAnchor('islet-results');
}
async function load() {
  failed.value = false;
  try {
    const value = await loadVersionedData<Islets>('fieldIslets');
    if (!value?.islands?.length || !value.landing) throw new Error('Missing island data');
    data.value = value;
    const table = await loadVersionedData<TravelData>('starseaTravel').catch(() => undefined);
    travel.value = new Map(table?.islands.map(island => [island.id, island]));
  } catch { failed.value = true; }
}
onLoad(options => {
  const params = pageOptions(options);
  keyword.value = params.q || (params.id ? '#' + params.id : '');
  void load();
});

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from '@dcloudio/uni-app';
import { shareCard, shareTimeline } from '../../shared/weixin-share';
const shareOptions = () => ({ path: '/pages/field/islets', title: '星屿资源与档位',
  query: { id: results.value.length === 1 ? results.value[0].id : undefined } });
onShareAppMessage(() => shareCard(shareOptions()));
onShareTimeline(() => shareTimeline(shareOptions()));
// #endif
</script>

<template>
  <WikiShell active="/guides/islets/">
    <view class="field-guide">
      <view class="fg-row">
        <h1 class="fg-title">星屿资源与档位</h1>
        <view class="fg-pills"><WikiLink class="fg-link" :href="starseaListPath">星海旅行</WikiLink></view>
      </view>
      <view v-if="failed" class="fg-card fg-row">
        <text role="alert">星屿资料加载失败</text>
        <WikiButton class="fg-pill" @click="load">重新加载</WikiButton>
      </view>
      <template v-else-if="data">
        <text class="fg-subtitle">常规登陆消耗 {{ data.landing.quantity }} 枚{{ data.landing.name }}</text>
        <view class="fg-card fg-list">
          <input class="fg-input" :value="keyword" placeholder="搜索岛名、生物、资源或编号" aria-label="搜索岛名、生物、资源或编号"
            @input="keyword = $event.detail.value" />
          <view class="fg-pills">
            <WikiButton v-for="area in regions" :key="area.label" class="fg-pill" :class="{ 'is-active': area.key === region }"
              :aria-pressed="area.key === region" @click="region = area.key">{{ area.label }}</WikiButton>
          </view>
          <text class="fg-muted">档位按配置顺序列出原始权重，不能直接换算成出现概率。资源清单仅包含已确认的关联。</text>
          <text class="fg-muted">{{ islandStarHint }}</text>
        </view>
        <view id="islet-results" class="fg-row islet-results">
          <text class="fg-heading" role="status">找到 {{ results.length }} 座星屿</text>
          <WikiButton v-if="keyword || region" class="fg-pill" @click="reset">重置筛选</WikiButton>
        </view>
        <view v-if="!results.length" class="fg-note">试试其他资源名称或切换到全部地区。</view>
        <WikiPager :page="page" :pages="pages" top @change="changePage" />
        <view class="fg-grid islet-grid">
          <view v-for="item in rows" :key="item.id" class="fg-card fg-list">
            <view class="fg-row">
              <h2 class="fg-heading">{{ item.name }}</h2>
              <text class="fg-muted">{{ item.area }} · #{{ item.id }}</text>
            </view>
            <view class="fg-row fg-note"><text>档位权重</text><text class="weight">{{ item.values }}</text></view>
            <view v-if="item.creatures.length" class="fg-list">
              <text class="fg-muted">生物</text>
              <IslandResourceTags group="creatures" :items="item.creatures" />
            </view>
            <view v-if="item.resources.length" class="fg-list">
              <text class="fg-muted">其他资源</text>
              <IslandResourceTags group="plants" :items="item.resources" :theme="item.theme" />
            </view>
            <text v-if="!item.creatures.length && !item.resources.length" class="fg-muted">本岛的资源资料待补充。</text>
            <WikiLink class="fg-link island-link" :href="item.href">查看岛屿资源表</WikiLink>
          </view>
        </view>
        <WikiPager :page="page" :pages="pages" @change="changePage" />
      </template>
      <text v-else class="fg-muted" role="status">正在加载星屿资料…</text>
    </view>
  </WikiShell>
</template>

<style scoped>
@import './field-guide.css';
.islet-results { scroll-margin-top: 90px; }
.islet-grid { align-items: start; }
.weight { font-weight: 700; font-variant-numeric: tabular-nums; }
.island-link { align-self: flex-start; }
</style>
