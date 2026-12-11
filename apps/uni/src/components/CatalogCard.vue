<script setup lang="ts">
import { asset } from "../shared/assets";
import WikiLink from "./WikiLink.vue";

defineProps<{
  name: string; icon?: string; sub?: string; tags?: string[]; tagTones?: string[]; href?: string;
  inlineLink?: boolean; tier?: string; tierLabel?: string; cover?: string; suit?: boolean; tagsInHeader?: boolean; hidePlaceholder?: boolean;
  thumbSize?: "sm" | "md" | "lg";
  expanded?: boolean;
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
        <view v-if="icon || (!cover && !hidePlaceholder)" class="thumb-box" :class="['thumb-' + (thumbSize ?? 'md'), icon ? 'card-tier-orb' : 'thumb-placeholder']" :data-icon-tier="icon ? tier : undefined">
          <!-- #ifdef H5 -->
          <img v-if="icon" class="catalog-icon" :src="asset(icon)" alt="" loading="lazy" decoding="async" />
          <!-- #endif -->
          <!-- #ifndef H5 -->
          <image v-if="icon" class="catalog-icon" :src="asset(icon)" mode="aspectFit" lazy-load />
          <!-- #endif -->
          <text v-if="!icon" class="thumb-placeholder-text" :data-chars="Math.min(name.length, 2)">{{ name.slice(0, 2) }}</text>
        </view>
        <view class="card-title-text">
          <view class="card-title-line">
            <button v-if="expanded !== undefined" class="card-title card-title-toggle" type="button" :aria-expanded="expanded"
              :title="expanded ? '收起详情' : '展开详情'" @click="$emit('follow')">{{ name }}</button>
            <strong v-else class="card-title">{{ name }}</strong>
            <text v-if="tierLabel" class="card-tier-pill">{{ tierLabel }}</text>
          </view>
          <view v-if="$slots.sub" class="card-sub-tags"><slot name="sub" /></view>
          <view v-else-if="tagsInHeader && tags?.length" class="card-sub-tags">
            <text v-for="(tag, index) in tags" :key="tag" class="tag tag-xs"
              :class="tagTones?.[index] ?? tagTonesDefault[index % tagTonesDefault.length]">{{ tag }}</text>
          </view>
          <view v-else-if="sub" class="card-sub">{{ sub }}</view>
        </view>
      </WikiLink>
      <view v-if="$slots['head-right']" class="card-head-right"><slot name="head-right" /></view>
      <view v-else-if="$slots.actions" class="card-head-right entry-actions is-compact"><slot name="actions" /></view>
    </view>
    <view v-if="tags?.length && !tagsInHeader" class="card-meta">
      <text v-for="(tag, index) in tags" :key="tag" class="tag tag-xs"
        :class="tagTones?.[index] ?? tagTonesDefault[index % tagTonesDefault.length]">{{ tag }}</text>
    </view>
    <slot />
  </article>
</template>

<style scoped>
.catalog-icon { display: block; width: 100%; height: 100%; object-fit: contain; }
.set-cover-img { width: 100%; height: 130px; }
.card-head-right { width: auto; flex: none; }
.card-title-line, .card-sub-tags { display: flex; flex-wrap: wrap; align-items: center; min-width: 0; }
.card-title-line { gap: 3px 7px; }
.card-title-line .card-tier-pill { flex: none; margin-top: 0; }
.card-sub-tags { gap: 4px; margin-top: 3px; }
.card-sub-tags :deep(.tag) { max-width: 100%; white-space: nowrap; }
.card-title-toggle { max-width: 100%; padding: 0; border: 0; background: transparent; color: inherit; text-align: start; }
.card-title-toggle:hover, .card-title-toggle:focus-visible { text-decoration: underline; }
</style>
