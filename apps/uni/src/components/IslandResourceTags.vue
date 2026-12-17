<script setup lang="ts">
import { computed } from 'vue';
import { islandResourceColors, type IslandResource } from '../../../../src/lib/starsea-travel';
import { asset } from '../shared/assets';
import { islandItemState, toggleIslandMark } from '../shared/starsea';
import WikiImage from './WikiImage.vue';
import IslandCreatureStars from './IslandCreatureStars.vue';

const props = defineProps<{ group: keyof typeof islandResourceColors; items?: IslandResource[]; theme?: string }>();
const rows = computed(() => {
  return props.items?.map(item => ({ item, ...islandItemState(item), specialty: !!item.specialty }));
});
</script>

<template>
  <view v-if="rows?.length" class="mat-list travel-resources" :class="{ 'travel-animals': group === 'creatures' }">
    <template v-for="({ item, mark, checked, specialty }, index) in rows" :key="index">
      <IslandCreatureStars v-if="mark?.kind === 'creatures'" :item="item" />
      <view v-else class="mat-pill mat-pill-sm travel-pill" :class="[item.tier ? 'island-q-' + item.tier : '', { 'reward-selected': checked }]" :title="item.detail">
        <button v-if="mark" type="button" class="reward-choice" :aria-pressed="checked"
          :aria-label="(checked ? '取消标记' : '标记') + item.name" @click.stop="toggleIslandMark(item)">
          <text class="reward-check" aria-hidden="true">{{ checked ? '✓' : '' }}</text>
          <WikiImage v-if="item.icon" loading="lazy" class="pill-icon" style="width:20px;height:20px;flex:none" :src="asset(item.icon)" alt="" mode="aspectFit" />
          <text>{{ item.name }}<text v-if="item.quantity !== undefined"> ×{{ item.quantity }}</text></text>
        </button>
        <view v-else class="travel-readonly">
          <WikiImage v-if="item.icon" loading="lazy" class="pill-icon" style="width:20px;height:20px;flex:none" :src="asset(item.icon)" alt="" mode="aspectFit" />
          <text>{{ item.name }}{{ item.quantity === undefined ? '' : ' ×' + item.quantity }}{{ item.referenceOnly ? '（参考图）' : '' }}</text>
        </view>
        <text v-if="specialty" class="travel-specialty tag tag-xs">特产</text>
      </view>
    </template>
  </view>
  <text v-else>—</text>
</template>

<style scoped>
.travel-resources { min-width: 0; gap: 5px; }
.travel-resources .travel-pill { gap: 0; padding: 0; box-sizing: border-box; max-width: 100%; min-width: 0; white-space: normal; line-height: 1.4; color: var(--ink-2); }
.travel-pill .reward-choice, .travel-readonly { display: inline-flex; align-items: center; gap: 4px; margin: 0; padding: 4px 7px; box-sizing: border-box; min-height: 34px; min-width: 0; border: none; background: transparent; font: inherit; font-size: 12px; color: inherit; white-space: normal; overflow-wrap: anywhere; text-align: left; }
.reward-choice { cursor: pointer; }
.reward-choice::after { border: 0; }
.reward-check { flex: none; width: 14px; height: 14px; border-radius: 50%; border: 1px solid currentColor; text-align: center; line-height: 14px; }
.travel-pill .pill-icon { width: 20px; height: 20px; flex: none; }
.travel-resources .reward-selected { background: #def4e7; border-color: #63af88; color: #185d40; }
.reward-selected .reward-check { background: #267851; border-color: #267851; color: white; }
.travel-resources.travel-animals { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 204px), 1fr)); align-items: stretch; }
.travel-specialty.tag { flex: none; margin-right: 4px; background: #a63812; color: #fff8ef; font-weight: 800; }
[data-theme="night"] .travel-specialty.tag { background: #ffad70; color: #451c0d; }
</style>
