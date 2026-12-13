<script setup lang="ts">
import { onMounted, ref, shallowRef } from 'vue';
import { asset } from '../shared/assets';
import type { GiftSelection } from '../shared/neighbors';
import type { CatalogItem } from '../shared/catalog';
import type { CookingData, Recipe } from '../shared/cooking';
import type { Creature } from '../shared/creatures';
import type { GardeningData } from '../shared/gardening';
import type { MarketCatalog, ShopPage } from '../../../../functions/_lib/types';
import { loadMarketCatalog, loadVersionedData } from '../shared/data';
import { fetchShopPage } from '../shared/market-api';
import WikiButton from './WikiButton.vue';
import WikiImage from './WikiImage.vue';
import WikiLink from './WikiLink.vue';
import WikiDialog from './WikiDialog.vue';
import CatalogItemSummary from './CatalogItemSummary.vue';
import MarketListing from './MarketListing.vue';
import RecipeDetails from './RecipeDetails.vue';

const props = defineProps<{ selection: GiftSelection }>();
const emit = defineEmits<{ close: [] }>();
const { gift } = props.selection;
const kind = gift.href?.startsWith('/appearance/') ? 'appearance' : 'furniture';
const item = shallowRef<CatalogItem>();
const recipe = shallowRef<Recipe>();
const product = shallowRef<MarketCatalog['shop']['items'][number]>();
const info = ref('');
const status = ref<'loading' | 'ready' | 'error'>('loading');
function shopRows(page: ShopPage, id: number) {
  return page.posts.flatMap(({ id: postId, profile, items }) => items.filter(entry => entry.itemId === id)
    .map(entry => ({ postId, profile, entry, price: 0, inside: entry.inside })))
    .sort((a, b) => b.entry.updatedAt - a.entry.updatedAt);
}
const rows = shallowRef<ReturnType<typeof shopRows>>([]);
async function load() {
  status.value = 'loading';
  try {
    const { href = '', id, name } = gift;
    if (href.startsWith('/cooking/')) {
      recipe.value = (await loadVersionedData<CookingData>('cooking')).recipes.find(r => r.productId === id);
    } else if (href.startsWith('/creatures/')) {
      const c = (await loadVersionedData<Creature[]>('creatures')).find(c => c.id === id);
      if (c) info.value = [c.method, c.region, c.habitat, c.season, c.time, c.weather].filter(Boolean).join(' · ');
    } else if (href.startsWith('/gathering/') || href.startsWith('/gardening/')) {
      const garden = await loadVersionedData<GardeningData>('gardening');
      info.value = garden.gathering.find(g => g.id === id)?.source || garden.chains.find(c => c.seedId === id)?.chain || '';
    } else if (href.startsWith('/appearance/') || href.startsWith('/furniture/')) {
      const catalog = await loadVersionedData<CatalogItem[]>(kind === 'appearance' ? 'appearanceIndex' : 'furnitureIndex');
      // 服饰礼物使用物品编号，商店使用穿戴条目编号。
      item.value = catalog.find(i => i.id === id) ?? (kind === 'appearance' ? catalog.find(i => i.name === name) : undefined);
      if (item.value?.daily) {
        const directory = await loadMarketCatalog<MarketCatalog>();
        product.value = directory.shop.items.find(i => i.itemId === item.value?.id);
        if (product.value) rows.value = shopRows(await fetchShopPage({ q: product.value.name }), product.value.itemId);
      }
    }
    status.value = 'ready';
  } catch { status.value = 'error'; }
}
onMounted(load);
</script>

<template>
  <WikiDialog panel="neighbor-gift" :title="gift.name" @close="emit('close')">
    <view class="journal-panel wiki-stack gift-panel">
      <view class="journal-panel-header">
        <view class="journal-panel-title-row">
          <WikiImage v-if="gift.icon" class="wiki-thumb" :src="asset(gift.icon)" mode="aspectFit" alt="" />
          <view>
            <view class="card-title">{{ gift.name }}</view>
            <text class="tag tag-xs" :class="selection.preference === 'like' ? 'tag-green' : 'tag-red'">{{ selection.neighborName }}{{ selection.preference === 'like' ? '偏爱' : '反感' }}</text>
            <text v-if="selection.affinity" class="tag tag-xs tag-gold">亲密度 +{{ selection.affinity }}</text>
          </view>
        </view>
        <WikiButton class="icon-btn" title="关闭" aria-label="关闭" @click="emit('close')">✕</WikiButton>
      </view>
      <template v-if="recipe">
        <view class="wiki-row"><text class="tag tag-gold">{{ recipe.appliance }}</text><text>{{ recipe.summary }}</text></view>
        <text v-if="recipe.obtain" class="wiki-muted">菜谱获取：{{ recipe.obtain }}</text>
        <RecipeDetails :recipe="recipe" />
      </template>
      <template v-else-if="item">
        <text v-if="item.mats?.length" class="wiki-bold">制作材料</text>
        <CatalogItemSummary :item="item" :kind="kind" />
        <view v-if="product" class="wiki-stack" data-market-page="shop">
          <view class="wiki-row"><text class="wiki-bold">格连商店 · 今日互助</text><text class="wiki-muted">{{ product.tabs.join(' / ') }}</text></view>
          <MarketListing kind="shop" :name="product.name" :icon="product.icon" :quality-rank="product.qualityRank" :price="product.price" :rows="rows" compact />
          <view v-if="rows.length" class="market-position-legend">
            <view class="market-legend-item"><view class="market-swatch inside" />商店内部</view>
            <view class="market-legend-item"><view class="market-swatch outside" />商店外部</view>
          </view>
          <text v-else-if="status === 'ready'" class="wiki-muted">今天还没有人分享这件商品</text>
        </view>
      </template>
      <text v-else-if="info">{{ info }}</text>
      <text v-else-if="status === 'ready'" class="wiki-muted">获取方式待补录</text>
      <text v-if="status === 'loading'" role="status" class="wiki-muted">{{ item ? '正在查询格连商店…' : '正在读取礼物信息…' }}</text>
      <view v-if="status === 'error'" class="wiki-row" role="alert">{{ item ? '商店信息暂时无法加载' : '礼物信息加载失败' }}<WikiButton class="wiki-button" @click="load">重试</WikiButton></view>
      <view class="wiki-row">
        <WikiLink v-if="gift.href" :href="gift.href" class="tag tag-link">查看完整图鉴</WikiLink>
        <WikiLink v-if="item?.daily" :href="'/mutual/shop/?q=' + encodeURIComponent(gift.name)" class="tag tag-link tag-green">前往格连商店</WikiLink>
      </view>
    </view>
  </WikiDialog>
</template>

<style scoped>
.gift-panel { grid-template-columns: minmax(0, 1fr); }
.gift-panel .journal-panel-header { align-items: center; }
.gift-panel .wiki-stack { min-width: 0; grid-template-columns: minmax(0, 1fr); }
</style>
