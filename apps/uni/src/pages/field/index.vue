<script setup lang="ts">
import WikiLink from '../../components/WikiLink.vue';
import WikiShell from '../../components/WikiShell.vue';
import { fieldGroups } from '../../../../../src/lib/field-guides';

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from '@dcloudio/uni-app';
import { shareCard, shareTimeline } from '../../shared/weixin-share';
const share = { path: '/pages/field/index', title: '玩法指南' };
onShareAppMessage(() => shareCard(share));
onShareTimeline(() => shareTimeline(share));
// #endif
</script>

<template>
  <WikiShell active="/guides/">
    <view class="field-guide">
      <h1 class="fg-title">玩法指南</h1>
      <view v-for="section in fieldGroups" :key="section.title" class="fg-card fg-directory">
        <view class="fg-row">
          <h2 class="fg-heading">{{ section.title }}</h2>
          <view class="fg-pills">
            <WikiLink v-for="link in section.links" :key="link[1]" :href="link[1]" class="fg-pill">{{ link[0] }}</WikiLink>
          </view>
        </view>
        <view class="fg-grid">
          <WikiLink v-for="guide in section.guides" :key="guide.slug" :href="guide.entryHref" class="guide-card">
            <view class="fg-row"><text>{{ guide.title }}</text><text aria-hidden="true">›</text></view>
            <view class="fg-muted">{{ guide.summary }}</view>
          </WikiLink>
        </view>
      </view>
    </view>
  </WikiShell>
</template>

<style scoped>
@import './field-guide.css';
.fg-directory { padding: 0; gap: 0; }
.fg-directory > .fg-row { padding: 6px 12px; background: var(--paper-warm); border-radius: 11px 11px 0 0; }
.fg-directory .fg-grid { display: flex; flex-wrap: wrap; gap: 0; }
.fg-directory .guide-card { flex: 1 1 260px; min-width: 0; padding: 9px 12px; border-top: 1px solid var(--line-soft); color: var(--ink); text-decoration: none; }
.guide-card .fg-row { font-weight: 800; margin-bottom: 2px; }
.guide-card:focus-visible { outline: 2px solid var(--ink-2); outline-offset: -3px; }
@media (hover: hover) { .fg-directory .guide-card:hover { background: var(--paper-soft); } }
</style>
