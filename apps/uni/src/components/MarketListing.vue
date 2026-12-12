<script setup lang="ts">
import { computed } from "vue";
import { itemQuality, type IconTier } from "../../../../src/lib/catalog-quality";
import { asset } from "../shared/assets";
import { NativeButton } from "./NativeControls";

const props = defineProps<{
  kind: "crops" | "shop" | "consignments"; name: string; icon: string | null; tier?: IconTier; qualityRank?: number;
  price?: number | null; canShare: boolean; creature?: boolean;
}>();
const iconTier = computed(() => props.tier ?? itemQuality(props.qualityRank)?.tier);
const columns = computed(() => [
  ...(props.kind === "consignments" && props.creature ? [["stars", "星级"], ["size", "尺寸"]] : []),
  ...(props.kind === "consignments" ? [["quantity", "数量"]] : []),
  ...(props.kind !== "shop" ? [["price", "价格"]] : []),
  ["nick", "昵称"], ["starCode", "星空码"], ["uid", "UID"],
  ["time", "时间"],
  ...(props.kind === "consignments" ? [["action", "售罄"]] : []),
]);

const emit = defineEmits<{ share: [] }>();
</script>

<template>
  <article class="card wiki-card market-listing" :class="['market-listing-' + kind, { 'card-icon-core': icon }]"
    :data-consignment-creature="creature ? '' : undefined">
    <div class="card-head">
      <div class="card-title-row card-heading">
        <span v-if="icon" class="thumb-box thumb-md card-tier-orb" :data-icon-tier="iconTier">
          <img :src="asset(icon)" alt="" loading="lazy" decoding="async" />
        </span>
        <div class="card-title-text"><span class="card-title-line">
          <strong class="card-title" :title="name">{{ name }}</strong>
          <span v-if="price != null" class="market-listing-ref" :title="'参考价 ' + price + ' 碎钱'">
            <span class="market-price-frag"><img class="market-price-icon" :src="asset('standalone/58952.png')" alt="" />{{ price.toLocaleString('zh-CN') }} 碎钱</span>
          </span>
          <slot name="title" />
        </span></div>
      </div>
      <div class="card-head-right"><NativeButton class="btn-storybook market-share" type="button" :aria-label="'分享' + name" :disabled="!canShare" @click="emit('share')">分享</NativeButton></div>
    </div>
    <div class="market-list-body">
      <div class="market-list-head" aria-hidden="true">
        <span v-for="[key, label] in columns" :key="key" :class="'market-cell-' + key">{{ label }}</span>
      </div>
      <div class="market-list-viewport" tabindex="0" role="region" :aria-label="name + '的报价'">
        <ul class="market-list-rows" role="list"><slot /></ul>
        <slot name="more" />
      </div>
    </div>
  </article>
</template>
