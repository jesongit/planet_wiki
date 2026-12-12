<script setup lang="ts">
import { giftGuideAffinity, giftGuideSource } from "../../../../src/lib/neighbor-gift-affinity";
import { neighborGiftTags } from "../../../../src/lib/neighbor-gift-tags";
import { asset } from "../shared/assets";
import type { Neighbor } from "../shared/neighbors";
import WikiLink from "./WikiLink.vue";

defineProps<{ neighbor: Neighbor; compact?: boolean }>();
const groups = [["like", "偏爱礼物", "tag-green"], ["dislike", "反感礼物", "tag-red"]] as const;
const tags = [["likeTags", "好感词条", "tag-green"], ["dislikeTags", "反感词条", "tag-red"]] as const;
</script>

<template>
  <div :class="compact ? 'neighbor-gift-list' : 'grid grid-2'">
    <div v-for="[key, label, tone] in groups" :key="key" :class="compact ? 'neighbor-pref-preview' : ['pref-panel', 'is-' + key]">
      <span v-if="compact" class="tag tag-xs neighbor-pref-label" :class="tone">{{ label }}</span>
      <div v-else class="pref-panel-head"><span class="tag neighbor-pref-label" :class="tone">{{ label }}</span><span>{{ neighbor.prefs[key].length }} 项</span></div>
      <div v-if="neighbor.prefs[key].length || compact" class="mat-list">
        <WikiLink v-for="gift in neighbor.prefs[key]" :key="gift.id" :href="gift.href"
          :class="[compact ? 'mat-pill mat-pill-sm' : 'gift-pill is-' + key, { 'neighbor-gift-link': gift.href }]">
          <img v-if="gift.icon" :class="{ 'pill-icon': compact }" :src="asset(gift.icon)" alt="" loading="lazy" /><span>{{ gift.name }}</span>
          <span v-if="key === 'like' && giftGuideAffinity[neighbor.npcId]?.[gift.id]" class="tag tag-xs neighbor-affinity"
            :class="{ 'is-four': giftGuideAffinity[neighbor.npcId]?.[gift.id] === 4 }" :title="giftGuideSource">+{{ giftGuideAffinity[neighbor.npcId]?.[gift.id] }}</span>
        </WikiLink>
        <span v-if="!neighbor.prefs[key].length" class="neighbor-pref-empty">暂无具名礼物</span>
      </div>
      <p v-else class="detail-text">暂无具名{{ label }}</p>
    </div>
  </div>
  <div v-if="neighborGiftTags[neighbor.npcId]" class="neighbor-gift-tags">
    <div v-for="[key, label, tone] in tags" :key="key" class="neighbor-pref-preview">
      <span class="tag tag-xs neighbor-pref-label" :class="tone">{{ label }}</span>
      <div class="mat-list"><span v-for="tag in neighborGiftTags[neighbor.npcId]?.[key]" :key="tag" class="mat-pill mat-pill-sm">{{ tag }}</span></div>
    </div>
  </div>
</template>

<style scoped>
.neighbor-gift-list { display: contents; }
.neighbor-gift-tags { display: grid; gap: 6px; margin-top: 8px; }
</style>
