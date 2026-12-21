<script setup lang="ts">
import { computed } from "vue";
import WikiImage from "./WikiImage.vue";
import { asset } from "../shared/assets";
import WikiLink from "./WikiLink.vue";

const props = defineProps<{
  name: string; icon?: string; sub?: string; tags?: string[]; tagTones?: string[]; href?: string;
  inlineLink?: boolean; tier?: string; tierLabel?: string | string[]; cover?: string; suit?: boolean; tagsInHeader?: boolean; hidePlaceholder?: boolean;
  thumbSize?: "sm" | "md" | "lg";
}>();
const primaryLabels = computed(() => [props.tierLabel].flat().filter(Boolean));
defineEmits<{ follow: [] }>();
const tagTonesDefault = ["tag-blue", "tag-gold", "tag-green", "tag-purple", "tag-coral"];
</script>

<template>
  <article class="card wiki-card catalog-card" :class="[tier && 'tier-' + tier, { 'card-hover': href, 'card-icon-core': icon && !cover }]"
    :data-tier="tier">
    <WikiLink v-if="cover" :href="href" class="set-cover" :class="{ 'is-suit': suit }" @follow="$emit('follow')">
      <WikiImage loading="lazy" :src="asset(cover)" :alt="name" mode="aspectFit" class="set-cover-img" />
    </WikiLink>
    <view class="card-head">
      <slot name="portrait" />
      <WikiLink :href="href" :inline="inlineLink" class="card-title-row card-heading" @follow="$emit('follow')">
        <view v-if="!$slots.portrait && (icon || (!cover && !hidePlaceholder))" class="catalog-thumb-wrap">
          <view class="thumb-box" :class="['thumb-' + (thumbSize ?? 'md'), icon ? 'card-tier-orb' : 'thumb-placeholder']" :data-icon-tier="icon ? tier : undefined">
            <WikiImage loading="lazy" v-if="icon" class="catalog-icon" :src="asset(icon)" :alt="cover ? '' : name" mode="aspectFit" />
            <text v-if="!icon" class="thumb-placeholder-text" :data-chars="Math.min(name.length, 2)">{{ name.slice(0, 2) }}</text>
          </view>
          <slot name="icon-badge" />
        </view>
        <view class="card-title-text">
          <view class="card-title-line">
            <strong class="card-title">{{ name }}</strong>
            <text v-for="label in primaryLabels" :key="label" class="card-tier-pill">{{ label }}</text>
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
.catalog-card { box-sizing: border-box; height: 100%; display: flex; flex-direction: column; }
.catalog-thumb-wrap { position: relative; flex: none; overflow: visible; }
.card-head-right { width: auto; flex: none; }
.card-title-line, .card-sub-tags { display: flex; flex-wrap: wrap; align-items: center; min-width: 0; }
.card-title-line { gap: 3px 7px; }
.card-title-line .card-tier-pill { flex: none; margin-top: 0; }
.card-sub-tags { gap: 4px; margin-top: 3px; }
.card-sub-tags :deep(.tag) { max-width: 100%; white-space: nowrap; }
</style>
