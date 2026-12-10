<script setup lang="ts">
import { asset } from "../shared/assets";
import WikiLink from "./WikiLink.vue";

defineProps<{
  name: string; icon?: string; sub?: string; tags?: string[]; tagTones?: string[]; href?: string;
  inlineLink?: boolean; tier?: string; tierLabel?: string; cover?: string; suit?: boolean;
}>();
defineEmits<{ follow: [] }>();
const tagTonesDefault = ["tag-blue", "tag-gold", "tag-green", "tag-purple", "tag-coral"];
</script>

<template>
  <article class="card wiki-card catalog-card" :class="[tier && 'tier-' + tier, { 'card-hover': href, 'card-icon-core': icon && !cover }]"
    :data-tier="tier">
    <WikiLink v-if="cover" :href="href" class="set-cover" :class="{ 'is-suit': suit }" @follow="$emit('follow')">
      <!-- #ifdef H5 -->
      <img :src="asset(cover)" :alt="name" loading="lazy" />
      <!-- #endif -->
      <!-- #ifndef H5 -->
      <image :src="asset(cover)" mode="aspectFit" class="set-cover-img" lazy-load />
      <!-- #endif -->
    </WikiLink>
    <view class="card-head">
      <WikiLink :href="href" :inline="inlineLink" class="card-title-row card-heading" @follow="$emit('follow')">
        <view v-if="icon || !cover" class="thumb-box thumb-md" :class="icon ? 'card-tier-orb' : 'thumb-placeholder'">
          <image v-if="icon" class="catalog-icon" :src="asset(icon)" mode="aspectFit" lazy-load />
          <text v-else class="thumb-placeholder-text">{{ name.slice(0, 2) }}</text>
        </view>
        <view class="card-title-text">
          <view class="card-title-line"><strong class="card-title">{{ name }}</strong>
            <text v-if="tierLabel" class="card-tier-pill">{{ tierLabel }}</text>
          </view>
          <view v-if="sub" class="card-sub">{{ sub }}</view>
        </view>
      </WikiLink>
      <view v-if="$slots.actions" class="card-head-right entry-actions is-compact"><slot name="actions" /></view>
    </view>
    <view v-if="tags?.length" class="card-meta">
      <text v-for="(tag, index) in tags" :key="tag" class="tag tag-xs"
        :class="tagTones?.[index] ?? tagTonesDefault[index % tagTonesDefault.length]">{{ tag }}</text>
    </view>
    <slot />
  </article>
</template>

<style scoped>
.catalog-icon { display: block; width: 100%; height: 100%; }
.set-cover-img { width: 100%; height: 130px; }
.card-head-right { width: auto; flex: none; }
</style>
