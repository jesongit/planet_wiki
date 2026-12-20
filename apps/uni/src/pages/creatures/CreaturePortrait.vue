<script setup lang="ts">
import { computed } from "vue";
import WikiImage from "../../components/WikiImage.vue";
import RatingBadge from "../../components/RatingBadge.vue";
import { asset } from "../../shared/assets";
import { creatureLevel } from "../../shared/journal";
const emit = defineEmits<{ open: [id: number] }>();

defineOptions({ options: { virtualHost: true } });
const props = defineProps<{ id: number; name: string; icon?: string | null; tier?: string; large?: boolean }>();
const level = computed(() => creatureLevel(props.id));
const hint = computed(() => `${props.name}，${level.value === 4 ? '已焕彩' : '点击图标打开详情'}`);
function open() {
  if (!props.large) emit('open', props.id);
}
</script>

<template>
  <view class="creature-portrait-wrap">
    <view :data-icon-tier="level === 4 ? 'prismatic' : tier" class="creature-portrait thumb-box" :class="[large ? 'thumb-xl' : 'thumb-md card-tier-orb', { 'is-radiant': level === 4 }]"
      role="button" tabindex="0" :title="hint" :aria-label="hint" @click.stop="open">
      <WikiImage v-if="icon" loading="lazy" :class="large ? 'wiki-hero-image' : 'catalog-icon'" :src="asset(icon)" :alt="name" mode="aspectFit" />
      <text v-else>{{ name.slice(0, 1) }}</text>
    </view>
    <RatingBadge v-if="!large" kind="creatures" :id="id" />
  </view>
</template>

<style scoped>
.creature-portrait { position: relative; flex: none; cursor: pointer; user-select: none; -webkit-touch-callout: none; }
.creature-portrait-wrap { position: relative; flex: none; overflow: visible; }
.creature-portrait :deep(.catalog-icon), .creature-portrait :deep(.wiki-hero-image) { width: 100%; height: 100%; pointer-events: none; object-fit: contain; }
.creature-portrait:focus-visible { outline: 2px solid var(--ink); outline-offset: 4px; }
.creature-portrait.is-radiant.thumb-box { background: linear-gradient(130deg, #ffe1ed, #e5dbff, #baf6f3); box-shadow: 0 0 0 2px #bb83df, 0 2px 10px #9372e54a; }
</style>
