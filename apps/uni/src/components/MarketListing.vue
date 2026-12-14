<script setup lang="ts">
defineOptions({ options: { virtualHost: true, styleIsolation: "apply-shared" } });
import type { Publisher } from "../../../../functions/_lib/types";
import type { ConsignmentListing } from "../shared/market-api";
import MarketIdentity from "./MarketIdentity.vue";
import WikiScroll from "./WikiScroll.vue";
import { quoteTime } from "../shared/market-time";
import { computed } from "vue";
import { useMarketBatch } from "../shared/market-render";
import { itemQuality, type IconTier } from "../../../../src/lib/catalog-quality";
import { asset } from "../shared/assets";
import WikiButton from "./WikiButton.vue";
import WikiIcon from "./WikiIcon.vue";
import WikiImage from "./WikiImage.vue";

const props = defineProps<{
  kind: "crops" | "shop" | "consignments"; name: string; icon: string | null; tier?: IconTier; qualityRank?: number;
  price?: number | null; canShare?: boolean; compact?: boolean; creature?: boolean;
  rows?: { postId: string; profile: Publisher; entry: { updatedAt: number }; price: number; inside?: boolean }[];
  listings?: ConsignmentListing[]; now?: number; count?: number; sizeTag?: string | null;
  shiny?: boolean; hasMore?: boolean; autoMore?: boolean; busy?: boolean; confirming?: string;
}>();
const iconTier = computed(() => props.tier ?? itemQuality(props.qualityRank)?.tier);
const columns = computed(() => [
  ...(props.kind === "consignments" && props.creature ? [["stars", "星级"], ["size", "尺寸"]] : []),
  ...(props.kind !== "shop" ? [["price", "价格"]] : []),
  ["nick", "昵称"], ["starCode", "星空码"], ["uid", "UID"],
  ["time", "时间"],
  ...(props.kind === "consignments" ? [["action", "互动"]] : []),
]);

const emit = defineEmits<{
  share: [];
  soldOut: [listing: ConsignmentListing]; more: []; cancelConfirm: [];
}>();

function range(min: number, max: number) {
  return min === max ? min.toLocaleString('zh-CN') : min.toLocaleString('zh-CN') + '–' + max.toLocaleString('zh-CN');
}
const quotes = computed(() => {
  if (props.kind === 'consignments') return (props.listings ?? []).map(({ id, profile, entry, updatedAt }) => ({
    id, profile, updatedAt, inside: false, stars: entry.stars ? entry.stars + ' 星' : '—', size: String(entry.size ?? '—'),
    price: range(entry.priceMin, entry.priceMax),
  }));
  return (props.rows ?? []).map(row => ({
    id: row.postId, profile: row.profile, updatedAt: row.entry.updatedAt, inside: row.inside,
    stars: '', size: '', price: row.price.toLocaleString('zh-CN'),
  }));
});
// 微信插槽和组件宿主都可能改变直接子节点。表头与每行共用同一组原生 flex 单元格。
const tracks = computed(() => {
  // #ifdef H5
  return columns.value.map(([key, label]) => ({ key, label, width: 0 }));
  // #endif
  // #ifndef H5
  const widths: Record<string, number> = { stars: 38, size: 54, price: 48, nick: 58, starCode: 66, uid: 74, time: 62, action: 50 };
  for (const row of quotes.value) {
    widths.price = Math.max(widths.price, 28 + row.price.length * 8);
    widths.nick = Math.min(80, Math.max(widths.nick, 8 + Array.from(row.profile.nick || '').length * 12));
    widths.starCode = Math.max(widths.starCode, 14 + (row.profile.starCode || '').length * 8);
    widths.uid = Math.max(widths.uid, 14 + (row.profile.uid || '').length * 8);
  }
  return columns.value.map(([key, label]) => ({ key, label, width: widths[key] }));
  // #endif
});
const tableWidth = computed(() => tracks.value.reduce((sum, column) => sum + column.width, 0));
const renderedQuotes = useMarketBatch(quotes, [() => quotes.value[0]?.id], 8);
const quoteRows = computed(() => renderedQuotes.value.map(row => ({
  id: row.id, inside: row.inside,
  values: {
    stars: row.stars, size: row.size, price: row.price,
    nick: row.profile.nick?.trim() || (props.kind === 'consignments' ? '—' : '神秘谷民'),
    starCode: row.profile.starCode, uid: row.profile.uid, time: quoteTime(row.updatedAt, props.now),
  } as Record<string, string>,
})));
function confirmSale(id: string) {
  const listing = props.listings?.find(item => item.id === id);
  if (listing && !props.busy) emit('soldOut', listing);
}
</script>

<template>
  <view class="card wiki-card market-listing" :class="['market-listing-' + kind, { 'card-icon-core': !!icon, 'market-creature': creature }]"
    :data-consignment-creature="creature ? '' : undefined">
    <view class="card-head">
      <view class="card-title-row card-heading">
        <view v-if="icon" class="thumb-box thumb-md card-tier-orb" :data-icon-tier="iconTier" :class="'market-orb-' + iconTier">
          <WikiImage mode="aspectFit" :src="asset(icon)" alt="" class="market-orb-image" loading="lazy" />
        </view>
        <view class="card-title-text"><view class="card-title-line">
          <text class="card-title" :title="name">{{ name }}</text>
          <view v-if="price != null" class="market-listing-ref" :title="'参考价 ' + price + ' 碎钱'">
            <view class="market-price-frag"><WikiImage mode="aspectFit" class="market-price-icon" :src="asset('standalone/58952.png')" alt="" />{{ price.toLocaleString('zh-CN') }} 碎钱</view>
          </view>
          <view v-if="sizeTag || shiny" class="market-consignment-variant-tags">
            <view v-if="sizeTag" class="tag tag-xs market-consignment-variant-tag tag-gold">{{ sizeTag.toUpperCase() }}</view>
            <view v-if="shiny" class="tag tag-xs market-consignment-variant-tag is-prismatic">焕彩</view>
          </view>
          <view v-if="count != null" class="market-consignment-card-count">共 {{ count }} 条</view>
        </view></view>
      </view>
      <view v-if="!compact" class="card-head-right"><WikiButton class="btn-storybook market-share" type="button" :aria-label="'分享' + name" :disabled="!canShare" @click="emit('share')">分享</WikiButton></view>
    </view>
    <WikiScroll v-if="!compact || quotes.length" horizontal class="market-horizontal">
      <view class="market-quotes" :class="{ 'market-list-body': !tableWidth }" :style="tableWidth ? { minWidth: tableWidth + 'px' } : undefined">
        <view class="market-quote-line market-quote-head" :class="{ 'market-list-head': !tableWidth }" aria-hidden="true">
          <view v-for="column in tracks" :key="column.key" class="market-quote-cell" :class="'market-cell-' + column.key"
            :style="column.width ? { width: column.width + 'px' } : undefined">{{ column.label }}</view>
        </view>
        <WikiScroll class="market-quote-scroll" @lower="autoMore && hasMore && !busy && emit('more')" :class="{ 'market-list-viewport': !tableWidth, 'market-quote-short': kind === 'shop' }" :label="name + '的报价'">
          <view :class="{ 'market-list-rows': !tableWidth }" role="list">
            <view v-for="row in quoteRows" :key="row.id" class="market-quote-line market-quote-row" role="listitem"
              :data-shop-position="kind === 'shop' ? (row.inside ? 'inside' : 'outside') : undefined"
              :title="kind === 'shop' ? (row.inside ? '商店内部' : '商店外部') : undefined"
              :class="{ 'market-list-row': !tableWidth, inside: kind === 'shop' && row.inside, outside: kind === 'shop' && !row.inside }">
              <view v-for="column in tracks" :key="column.key" class="market-quote-cell" :class="'market-cell-' + column.key"
                :style="column.width ? { width: column.width + 'px' } : undefined">
                <WikiButton v-if="column.key === 'action'" type="button" class="market-quote-button tag tag-xs tag-red market-copy market-identity market-listing-confirm"
                  :data-listing-confirming="confirming === row.id ? '' : undefined" :disabled="busy" :aria-label="(confirming === row.id ? '确认售罄：' : '标记售罄：') + name + '，' + row.values.nick"
                  :title="(confirming === row.id ? '确认售罄：' : '标记售罄：') + name"
                  @blur="confirming === row.id && emit('cancelConfirm')" @click="confirmSale(row.id)">
                  <text v-if="confirming === row.id">确认</text>
                  <WikiIcon v-else name="trash" />
                </WikiButton>
                <MarketIdentity v-else-if="(column.key === 'starCode' || column.key === 'uid') && row.values[column.key]"
                  :value="row.values[column.key]" :label="column.label" :uid="column.key === 'uid'" />
                <view v-else-if="column.key === 'price'" class="market-price-frag"><WikiImage mode="aspectFit" class="market-price-icon" :src="asset('standalone/58952.png')" alt="" />{{ row.values.price }}</view>
                <view v-else-if="column.key === 'nick'" class="market-nick" :title="row.values.nick"><text class="market-nick-text">{{ row.values.nick }}</text></view>
                <text v-else :class="{ 'market-list-time': column.key === 'time' }">{{ row.values[column.key] || '—' }}</text>
              </view>
            </view>
            <view v-if="listings && !listings.length" class="market-quote-empty market-list-empty">暂无有效报价</view>
          </view>
          <WikiButton v-if="hasMore" type="button" class="btn-storybook market-consignment-more" data-consignment-more :disabled="busy" @click="emit('more')">加载更多报价</WikiButton>
        </WikiScroll>
      </view>
    </WikiScroll>
  </view>
</template>
