<script setup lang="ts">
import { computed } from "vue";
import { itemQuality, type IconTier } from "../../../../src/lib/catalog-quality";
import { asset } from "../shared/assets";
import { NativeButton } from "./NativeControls";

const props = defineProps<{
  kind: "crops" | "shop" | "consignments"; name: string; icon: string | null; tier?: IconTier; qualityRank?: number;
  price?: number | null; shareLines: string[]; creature?: boolean;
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

async function share(event: MouseEvent) {
  if (!props.shareLines.length) return;
  const card = (event.currentTarget as HTMLElement).closest("article")!;
  const snapshot = card.cloneNode(true) as HTMLElement;
  const rows = snapshot.querySelector(".market-list-rows")!;
  rows.replaceChildren(...Array.from(rows.children).slice(0, 3));
  for (const node of snapshot.querySelectorAll(".card-head-right, .market-consignment-more")) node.remove();
  const content = card.closest("[data-market-page]")!.cloneNode(false) as HTMLElement;
  const listings = card.parentElement!.cloneNode(false) as HTMLElement;
  listings.classList.add("share-image-single-card");
  listings.append(snapshot);
  content.append(listings);
  const head = card.querySelector<HTMLElement>(".market-list-head")!;
  const body = head.parentElement!;
  const tableWidth = Number.parseFloat(getComputedStyle(head).minWidth);
  const cardInsets = card.getBoundingClientRect().width - body.getBoundingClientRect().width;
  const width = Math.max(440, Math.ceil(tableWidth + cardInsets + 16));
  const { openShareImage } = await import("../../../../src/scripts/share-image");
  await openShareImage({ title: props.name, content, width, lines: props.shareLines.slice(0, 3) });
}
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
      <div class="card-head-right"><NativeButton class="btn-storybook market-share" type="button" :aria-label="'分享' + name" @click="share">分享</NativeButton></div>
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
