<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { onHide } from "@dcloudio/uni-app";
import WikiImage from "../../components/WikiImage.vue";
import { asset } from "../../shared/assets";
import { creatureLevel, toggleCreatureStar } from "../../shared/journal";
import { creatureDetailUrl, navigateToLegacy } from "../../shared/routes";

defineOptions({ options: { virtualHost: true } });
const props = defineProps<{ id: number; name: string; icon?: string | null; tier?: string; large?: boolean }>();
const level = computed(() => creatureLevel(props.id));
const hint = computed(() => `${props.name}，${level.value === 4 ? '已焕彩' : '长按图标 3 秒标记焕彩'}`);
const holding = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;
let suppressClick = false;
let cleanup: (() => void) | undefined;
function cancel() {
  clearTimeout(timer);
  cleanup?.();
  cleanup = undefined;
  holding.value = false;
}
function begin() {
  cancel();
  suppressClick = false;
  if (level.value === 4) return;
  holding.value = true;
  timer = setTimeout(() => {
    suppressClick = true;
    cancel();
    try {
      toggleCreatureStar(props.id, 4);
      uni.showToast({ title: '已标记焕彩', icon: 'none' });
    } catch {
      uni.showToast({ title: '无法保存，请检查存储空间', icon: 'none' });
    }
  }, 3000);
}
function open() {
  if (!suppressClick && !props.large) navigateToLegacy(creatureDetailUrl(props.id));
}
watch([() => props.id, level], cancel, { flush: 'sync' });
onBeforeUnmount(cancel);
onHide(cancel);
function touchStart() {
  // #ifndef H5
  begin();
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
  const keyboard = 'key' in event;
  if (keyboard) {
    if (![' ', 'Enter'].includes(event.key) || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (event.repeat) return;
  } else if (!event.isPrimary || event.button !== 0) return;
  icon.focus({ preventScroll: true });
  begin();
  if (!holding.value && !keyboard) return;
  const controller = new AbortController();
  cleanup = () => controller.abort();
  const options = { signal: controller.signal, capture: true };
  for (const type of ['blur', 'scroll', 'pointercancel', 'pointerdown']) window.addEventListener(type, cancel, options);
  document.addEventListener('visibilitychange', cancel, options);
  if (keyboard) {
    window.addEventListener('keyup', e => {
      cancel();
      if (e.key === event.key) open();
    }, options);
  } else {
    window.addEventListener('pointerup', cancel, options);
    window.addEventListener('pointermove', e => {
      if (e.pointerId === event.pointerId && (e.buttons !== 1 || !icon.contains(document.elementFromPoint(e.clientX, e.clientY)))) cancel();
    }, options);
  }
}
// #endif
</script>

<template>
  <view ref="portrait" :data-icon-tier="level === 4 ? 'prismatic' : tier" class="creature-portrait thumb-box" :class="[large ? 'thumb-xl' : 'thumb-md card-tier-orb', { 'is-radiant': level === 4, holding }]"
    role="button" tabindex="0" :title="hint" :aria-label="hint" @click.stop="open"
    @touchstart="touchStart" @touchmove="touchCancel" @touchend="touchCancel" @touchcancel="touchCancel"
  >
    <WikiImage v-if="icon" loading="lazy" :class="large ? 'wiki-hero-image' : 'catalog-icon'" :src="asset(icon)" :alt="name" mode="aspectFit" />
    <text v-else>{{ name.slice(0, 1) }}</text>
    <view v-if="holding" class="hold-progress" />
  </view>
</template>

<style scoped>
.creature-portrait { position: relative; flex: none; cursor: pointer; user-select: none; -webkit-touch-callout: none; touch-action: pan-y; }
.creature-portrait :deep(.catalog-icon), .creature-portrait :deep(.wiki-hero-image) { width: 100%; height: 100%; pointer-events: none; object-fit: contain; }
.creature-portrait:focus-visible { outline: 2px solid var(--ink); outline-offset: 4px; }
.creature-portrait.is-radiant.thumb-box { background: linear-gradient(130deg, #ffe1ed, #e5dbff, #baf6f3); box-shadow: 0 0 0 2px #bb83df, 0 2px 10px #9372e54a; }
.hold-progress { position: absolute; bottom: 3px; left: 10%; width: 80%; height: 4px; border-radius: 4px; background: linear-gradient(90deg, #ef558a, #9264eb, #17abb2); transform-origin: left; animation: radiant-fill 3s linear; }
@keyframes radiant-fill { from { transform: scaleX(0); } to { transform: scaleX(1); } }
@media (prefers-reduced-motion: reduce) { .hold-progress { animation: none; } }
</style>
