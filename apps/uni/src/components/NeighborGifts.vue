<script setup lang="ts">
import { computed } from "vue";
import { giftGuideAffinity, giftGuideSource } from "../../../../src/lib/neighbor-gift-affinity";
import { neighborGiftTags } from "../../../../src/lib/neighbor-gift-tags";
import { asset } from "../shared/assets";
import type { GiftSelection, Neighbor } from "../shared/neighbors";
import WikiImage from "./WikiImage.vue";
import WikiButton from "./WikiButton.vue";

const props = defineProps<{ neighbor: Neighbor; compact?: boolean }>();
const emit = defineEmits<{ select: [selection: GiftSelection] }>();
const groups = [
  { key: "like", label: "偏爱礼物", tone: "tag-green", tagKey: "likeTags", tagLabel: "好感词条" },
  { key: "dislike", label: "反感礼物", tone: "tag-red", tagKey: "dislikeTags", tagLabel: "反感词条" },
] as const;
const affinity = computed(() => giftGuideAffinity[props.neighbor.npcId]);
const tags = computed(() => neighborGiftTags[props.neighbor.npcId]);
</script>

<template>
  <view :class="compact ? 'neighbor-gift-list' : 'grid grid-2 neighbor-gift-panels'">
    <view v-for="group in groups" :key="group.key" :class="compact ? 'neighbor-pref-preview' : 'pref-panel is-' + group.key">
      <text v-if="compact" class="tag tag-xs neighbor-pref-label" :class="group.tone">{{ group.label }}</text>
      <view v-else class="pref-panel-head">
        <text class="tag neighbor-pref-label" :class="group.tone">{{ group.label }}</text>
        <text>{{ neighbor.prefs[group.key].length }} 项</text>
      </view>
      <view v-if="neighbor.prefs[group.key].length || compact" class="mat-list">
        <WikiButton v-for="gift in neighbor.prefs[group.key]" :key="gift.id" type="button"
          @click="emit('select', { gift, neighborName: neighbor.name, preference: group.key, affinity: group.key === 'like' ? affinity?.[gift.id] : undefined })"
          :class="[compact ? 'mat-pill mat-pill-sm' : 'gift-pill is-' + group.key, 'neighbor-gift-link']">
          <WikiImage v-if="gift.icon" loading="lazy" :class="compact ? 'pill-icon' : 'neighbor-gift-icon'" :src="asset(gift.icon)" alt="" mode="aspectFit" />
          <text>{{ gift.name }}</text>
          <text v-if="group.key === 'like' && affinity?.[gift.id]" class="tag tag-xs neighbor-affinity"
            :class="{ 'is-four': affinity?.[gift.id] === 4 }" :title="giftGuideSource">+{{ affinity?.[gift.id] }}</text>
        </WikiButton>
        <text v-if="!neighbor.prefs[group.key].length" class="neighbor-pref-empty">暂无具名礼物</text>
      </view>
      <p v-else class="detail-text">暂无具名{{ group.label }}</p>
    </view>
  </view>
  <view v-if="tags" class="neighbor-gift-tags">
    <view v-for="group in groups" :key="group.tagKey" class="neighbor-pref-preview">
      <text class="tag tag-xs neighbor-pref-label" :class="group.tone">{{ group.tagLabel }}</text>
      <view class="mat-list"><text v-for="tag in tags[group.tagKey]" :key="tag" class="mat-pill mat-pill-sm">{{ tag }}</text></view>
    </view>
  </view>
</template>
