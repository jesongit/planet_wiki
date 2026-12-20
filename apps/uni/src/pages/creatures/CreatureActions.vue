<script setup lang="ts">
import WikiButton from "../../components/WikiButton.vue";
import { computed } from "vue";
import { CREATURE_STAR_LEVELS, type CreatureStar } from "../../../../../src/lib/journal-backup";
import { creatureLevel, toggleCreatureStar } from "../../shared/journal";

const props = defineProps<{ id: number; name: string; scores?: readonly number[]; inline?: boolean; outsideCodex?: boolean }>();
const current = computed(() => creatureLevel(props.id));
const radiant = computed(() => current.value === 4);

async function choose(level: CreatureStar) {
  if (radiant.value && level !== 4) {
    const id = props.id;
    const result = await uni.showModal({ title: "移除焕彩标记？", content: '将「' + props.name + '」改为普通 ' + level + ' 星。', confirmText: "确认更改" });
    if (!result.confirm || props.id !== id || !radiant.value) return;
  }
  toggleCreatureStar(props.id, level);
}

function label(level: number) {
  if (radiant.value && level === 3) return `${name} 已是 MAX，改回普通 3 星`;
  if (radiant.value) return '已焕彩，改为普通 ' + level + ' 星';
  const points = props.scores?.[level - 1];
  return `标记为 ${level} 星`
    + (points === undefined ? "" : ` · 累计 ${points} 分`)
    + (props.outsideCodex ? " · 不计入图鉴收藏值" : "")
    + (current.value === level ? " · 当前星级，再点取消标记" : "");
}
</script>

<template>
  <view class="entry-actions" :class="{ 'is-inline': inline }">
    <slot />
    <view class="creature-stars rating-stars creature-rating-stars" :class="{ 'is-radiant': radiant }" role="group" :aria-label="radiant ? name + ' 已焕彩（4 星）' : `生物标记星级 · ${current ? `当前 ${current} 星` : '未标记'}`">
      <WikiButton v-for="level in CREATURE_STAR_LEVELS" :key="level" type="button" class="entry-icon-btn creature-star"
        :class="['star-' + level, { 'is-active': current >= level }]" :aria-pressed="current >= level" :title="label(level)" :aria-label="label(level)"
        @click.stop="choose(level)" />
    </view>
  </view>
</template>
