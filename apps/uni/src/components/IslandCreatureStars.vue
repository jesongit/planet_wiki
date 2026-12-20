<script setup lang="ts">
import { computed } from 'vue';
import { CREATURE_STAR_LEVELS, type CreatureStar } from '../../../../src/lib/journal-backup';
import type { IslandResource } from '../../../../src/lib/starsea-travel';
import { asset } from '../shared/assets';
import { creatureLevel } from '../shared/journal';
import { chooseIslandStar } from '../shared/starsea';
import WikiButton from './WikiButton.vue';
import WikiImage from './WikiImage.vue';
import RatingBadge from './RatingBadge.vue';

defineOptions({ options: { virtualHost: true } });
const props = defineProps<{ item: IslandResource }>();
const current = computed(() => props.item.id ? creatureLevel(props.item.id) : 0);
const radiant = computed(() => current.value === 4);
const hint = computed(() => `${props.item.name}，${radiant.value ? '已焕彩' : '点击星级或焕彩按钮设置标记'}`);
function label(level: number) {
  const action = level === 4 ? radiant.value ? '已焕彩' : '标记焕彩'
    : radiant.value ? `已焕彩，改为普通 ${level} 星`
    : current.value === level ? `当前 ${level} 星，再点取消标记` : `标记为 ${level} 星`;
  return `${props.item.name}，${action}`;
}
async function choose(level: CreatureStar) {
  try {
    await chooseIslandStar(props.item, level);
    if (level === 4 && radiant.value) uni.showToast({ title: '已标记焕彩', icon: 'none' });
  } catch {
    uni.showToast({ title: '无法保存，请检查存储空间', icon: 'none' });
  }
}
</script>

<template>
  <view class="island-animal" :class="[item.tier ? 'island-q-' + item.tier : '', { 'is-radiant': radiant }]" :title="item.detail">
    <view class="island-portrait-wrap">
      <view class="island-portrait" :title="hint" :aria-label="hint">
        <WikiImage v-if="item.icon" loading="lazy" class="island-icon" style="width:28px;height:28px;flex:none" :src="asset(item.icon)" alt="" mode="aspectFit" />
        <text v-else>{{ item.name.slice(0, 1) }}</text>
      </view>
      <RatingBadge v-if="item.id" kind="creatures" :id="item.id" />
    </view>
    <text class="island-name">{{ item.name }}<text v-if="radiant"> · 焕彩</text></text>
    <view class="creature-stars rating-stars creature-rating-stars" :class="{ 'is-radiant': radiant }" role="group" :aria-label="item.name + '标记星级'">
      <WikiButton v-for="level in CREATURE_STAR_LEVELS" :key="level" type="button" class="entry-icon-btn creature-star"
        :class="['star-' + level, { 'is-active': current >= level }]" :aria-pressed="current >= level" :title="label(level)" :aria-label="label(level)"
        @click.stop="choose(level)" />
    </view>
  </view>
</template>

<style scoped>
.island-animal { display: flex; align-items: center; gap: 4px; min-width: 0; padding: 3px 4px; background: var(--paper-soft); border-radius: 12px; color: var(--ink-2); font-size: 12px; line-height: 1.4; }
.island-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.island-portrait-wrap { position: relative; flex: none; overflow: visible; }
.island-portrait { position: relative; display: flex; flex: none; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 50%; user-select: none; }
.island-portrait .island-icon { width: 28px; height: 28px; pointer-events: none; }
.is-radiant .island-portrait { background: linear-gradient(130deg, #ffe1ed, #e5dbff, #baf6f3); box-shadow: 0 0 0 1px #bb83df; }
.island-animal .creature-stars { flex: none; display: flex; align-items: center; gap: 0; }
.island-animal .creature-stars .entry-icon-btn.creature-star { width: 28px; min-width: 28px; height: 34px; inline-size: 28px; min-inline-size: 28px; }
</style>
