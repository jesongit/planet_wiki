<script setup lang="ts">
import type { Publisher } from "../../../../functions/_lib/types";
import { copyMarketText, displayNick } from "../../../../src/scripts/market-shared";
import { NativeButton } from "./NativeControls";

defineProps<{ profile: Publisher; showMissingNick?: boolean }>();
</script>

<template>
  <span class="market-nick" :title="showMissingNick ? profile.nick || '—' : displayNick(profile)">
    <span class="market-nick-text">{{ showMissingNick ? profile.nick || '—' : displayNick(profile) }}</span>
  </span>
  <template v-for="[key, label, tone] in [['starCode', '星空码', 'blue'], ['uid', ' UID', 'gold']] as const" :key="key">
    <NativeButton v-if="profile[key]" class="tag tag-xs market-copy market-identity" :class="['tag-' + tone, 'market-cell-' + key]" type="button"
      :title="'复制' + label + ' ' + profile[key]" :aria-label="'复制' + label + ' ' + profile[key]"
      @click="copyMarketText(profile[key], '已复制' + label, '请手动复制' + label)">{{ profile[key] }}</NativeButton>
    <span v-else class="market-list-placeholder" :class="'market-cell-' + key" :aria-label="label + ' 未填写'">—</span>
  </template>
</template>
