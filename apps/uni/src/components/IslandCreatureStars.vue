<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { onHide } from '@dcloudio/uni-app';
import { CREATURE_STAR_LEVELS, type CreatureStar } from '../../../../src/lib/journal-backup';
import type { IslandResource } from '../../../../src/lib/starsea-travel';
import { asset } from '../shared/assets';
import { creatureLevel } from '../shared/journal';
import { chooseIslandStar } from '../shared/starsea';
import WikiButton from './WikiButton.vue';
import WikiImage from './WikiImage.vue';

defineOptions({ options: { virtualHost: true } });
const props = defineProps<{ item: IslandResource }>();
const current = computed(() => props.item.id ? creatureLevel(props.item.id) : 0);
const radiant = computed(() => current.value === 4);
const hint = computed(() => `${props.item.name}，${radiant.value ? '已焕彩' : '长按图标 3 秒标记焕彩'}`);
function label(level: number) {
  const action = radiant.value ? `已焕彩，改为普通 ${level} 星`
    : current.value === level ? `当前 ${level} 星，再点取消标记` : `标记为 ${level} 星`;
  return `${props.item.name}，${action}`;
}
const holding = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;
let release: (() => void) | undefined;
let revision = 0;
function cancel() {
  clearTimeout(timer);
  release?.();
  release = undefined;
  holding.value = false;
}
function invalidate() { revision++; cancel(); }
watch([() => props.item.id, current], invalidate, { flush: 'sync' });
onBeforeUnmount(invalidate);
onHide(invalidate);
async function choose(level: CreatureStar) {
  cancel();
  const request = ++revision;
  try {
    await chooseIslandStar(props.item, level, () => request === revision);
    if (level === 4 && radiant.value) uni.showToast({ title: '已标记焕彩', icon: 'none' });
  } catch {
    uni.showToast({ title: '无法保存，请检查存储空间', icon: 'none' });
  }
}
function begin() {
  cancel();
  if (radiant.value) return;
  holding.value = true;
  timer = setTimeout(() => choose(4), 3000);
}
function touchStart(event: { touches: ArrayLike<unknown> }) {
  // #ifndef H5
  if (event.touches.length === 1) begin();
  else cancel();
  // #endif
}
function touchCancel() {
  // #ifndef H5
  cancel();
  // #endif
}
// #ifdef H5
const portrait = ref<{ $el: HTMLElement }>();
onMounted(() => {
  const icon = portrait.value!.$el;
  icon.addEventListener('pointerdown', press);
  icon.addEventListener('keydown', press);
  icon.addEventListener('contextmenu', event => event.preventDefault());
  icon.addEventListener('dragstart', event => event.preventDefault());
});
function press(event: PointerEvent | KeyboardEvent) {
  const icon = event.currentTarget as HTMLElement;
  if ('key' in event) {
    if (![' ', 'Enter'].includes(event.key) || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (event.repeat) return;
  } else if (!event.isPrimary || event.button !== 0) return;
  icon.focus({ preventScroll: true });
  begin();
  if (!holding.value) return;
  const controller = new AbortController();
  release = () => controller.abort();
  const options = { signal: controller.signal, capture: true };
  for (const type of ['blur', 'scroll', 'pointercancel', 'pointerdown', 'pointerup', 'keyup']) window.addEventListener(type, cancel, options);
  document.addEventListener('visibilitychange', cancel, options);
  if ('pointerId' in event) window.addEventListener('pointermove', e => {
    if (e.pointerId === event.pointerId && (e.buttons !== 1 || !icon.contains(document.elementFromPoint(e.clientX, e.clientY)))) cancel();
  }, options);
}
// #endif
</script>

<template>
  <view class="island-animal" :class="[item.tier ? 'island-q-' + item.tier : '', { 'is-radiant': radiant }]" :title="item.detail">
    <view ref="portrait" class="island-portrait" role="button" tabindex="0" :title="hint" :aria-label="hint"
      @touchstart="touchStart" @touchmove="touchCancel" @touchend="touchCancel" @touchcancel="touchCancel">
      <WikiImage v-if="item.icon" loading="lazy" class="island-icon" style="width:28px;height:28px;flex:none" :src="asset(item.icon)" alt="" mode="aspectFit" />
      <text v-else>{{ item.name.slice(0, 1) }}</text>
      <view v-if="holding" class="hold-progress" />
    </view>
    <text class="island-name">{{ item.name }}<text v-if="radiant"> · 焕彩</text></text>
    <view class="creature-stars" :class="{ 'is-radiant': radiant }" role="group" :aria-label="item.name + '标记星级'">
      <WikiButton v-for="level in CREATURE_STAR_LEVELS" :key="level" type="button" class="entry-icon-btn creature-star"
        :class="['star-' + level, { 'is-active': current >= level }]" :aria-pressed="current >= level" :title="label(level)" :aria-label="label(level)"
        @click.stop="choose(level)" />
    </view>
  </view>
</template>

<style scoped>
.island-animal { display: flex; align-items: center; gap: 4px; min-width: 0; padding: 3px 4px; background: var(--paper-soft); border-radius: 12px; color: var(--ink-2); font-size: 12px; line-height: 1.4; }
.island-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.island-portrait { position: relative; display: flex; flex: none; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 50%; cursor: pointer; user-select: none; -webkit-touch-callout: none; touch-action: pan-y; }
.island-portrait .island-icon { width: 28px; height: 28px; pointer-events: none; }
.island-portrait:focus-visible { outline: 2px solid var(--ink); }
.is-radiant .island-portrait { background: linear-gradient(130deg, #ffe1ed, #e5dbff, #baf6f3); box-shadow: 0 0 0 1px #bb83df; }
.hold-progress { position: absolute; bottom: 1px; left: 5%; width: 90%; height: 4px; border-radius: 4px; background: linear-gradient(90deg, #ef558a, #9264eb, #17abb2); transform-origin: left; animation: radiant-fill 3s linear; }
@keyframes radiant-fill { from { transform: scaleX(0); } to { transform: scaleX(1); } }
@media (prefers-reduced-motion: reduce) { .hold-progress { animation: none; } }
.island-animal .creature-stars { flex: none; display: flex; align-items: center; gap: 0; }
.island-animal .creature-stars .entry-icon-btn.creature-star { width: 28px; min-width: 28px; height: 34px; inline-size: 28px; min-inline-size: 28px; }
</style>
