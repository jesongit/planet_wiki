<script setup lang="ts">
defineOptions({ options: { virtualHost: true } });
import { computed, onMounted, ref, watch } from "vue";
import { identityKey } from "../../../../../functions/_lib/merge";
import { LIMITS, normalizeProfile } from "../../../../../functions/_lib/validate";
import type { Publisher } from "../../../../../functions/_lib/types";
import { readMarketProfile, saveMarketProfile } from "../../shared/market-profile";
import { marketHistoryKey as historyKey } from '../../../../../src/lib/journal-profile.ts';
import WikiButton from "../../components/WikiButton.vue";
import MarketInput from "../../components/MarketInput.vue";

const emit = defineEmits<{ change: [profile: Publisher] }>();
const profile = ref(readMarketProfile());
const clean = computed(() => ({ nick: profile.value.nick.trim(), starCode: profile.value.starCode.replace(/\s/g, ''), uid: profile.value.uid.replace(/\s/g, '') }));
const nick = ref<InstanceType<typeof MarketInput>>();
const starCode = ref<InstanceType<typeof MarketInput>>();
const uid = ref<InstanceType<typeof MarketInput>>();
const hint = ref("");
const invalid = ref("");
function readHistory(): Publisher[] {
  try {
    let raw: unknown;
    // #ifdef H5
    raw = JSON.parse(localStorage.getItem(historyKey) ?? '[]');
    // #endif
    // #ifndef H5
    raw = uni.getStorageSync(historyKey);
    // #endif
    if (!Array.isArray(raw)) return [];
    const rows = new Map<string, Publisher>();
    for (const row of raw.slice(0, 200)) {
      const result = normalizeProfile(row);
      if (result.ok && !rows.has(identityKey(result.value))) rows.set(identityKey(result.value), result.value);
    }
    return [...rows.values()].slice(0, 12);
  } catch { return []; }
}
const history = ref(readHistory());
function remember(owner: Publisher, remove = false) {
  const others = readHistory().filter(row => identityKey(row) !== identityKey(owner));
  history.value = remove ? others : [owner, ...others].slice(0, 12);
  try {
    // #ifdef H5
    localStorage.setItem(historyKey, JSON.stringify(history.value));
    // #endif
    // #ifndef H5
    uni.setStorageSync(historyKey, history.value);
    // #endif
  } catch { /* 历史不可写时仍保留本次表单 */ }
}
function showError(message: string, field = '') {
  hint.value = message;
  invalid.value = field;
  if (field === 'nick') nick.value?.focus();
  if (field === 'starCode') starCode.value?.focus();
  if (field === 'uid') uid.value?.focus();
}
watch(clean, value => {
  showError(value.starCode || value.uid ? '' : '星空码和 UID 至少填一个，方便谷民找到你');
  emit('change', value);
});
onMounted(() => emit('change', clean.value));
defineExpose({
  validate() {
    const result = normalizeProfile(clean.value);
    if (result.ok) { showError(''); return result.value; }
    showError(result.error.message, result.error.field);
    return null;
  },
  showError,
  save(owner: Publisher) { saveMarketProfile(owner); remember(owner); },
});
</script>

<template>
  <view class="market-profile" data-market-profile>
    <label class="market-field">
      <text class="market-field-label">昵称（选填）</text>
      <MarketInput ref="nick" v-model="profile.nick" :class="{ 'is-invalid': invalid === 'nick' }" data-profile-field="nick" :maxlength="LIMITS.nickMax" aria-label="昵称" placeholder="选填，展示给其他谷民" />
    </label>
    <label class="market-field">
      <text class="market-field-label">星空码</text>
      <MarketInput ref="starCode" v-model="profile.starCode" :class="{ 'is-invalid': invalid === 'starCode' }" data-profile-field="starCode" :maxlength="LIMITS.starCodeMax" aria-label="星空码" placeholder="字母、数字、- 或 _" :spellcheck="false" />
    </label>
    <label class="market-field">
      <text class="market-field-label">UID</text>
      <MarketInput ref="uid" v-model="profile.uid" :class="{ 'is-invalid': invalid === 'uid' }" data-profile-field="uid" :maxlength="LIMITS.uidMax" aria-label="UID" placeholder="游戏内玩家 ID" numeric />
    </label>
    <view v-if="history.length" class="market-history" data-profile-history>
      <text class="market-history-label">历史填写</text>
      <view class="market-history-list" data-profile-history-list>
        <view v-for="(owner, index) in history" :key="index" class="market-history-item">
          <WikiButton class="market-history-tag" title="填入这个身份" @click="profile = { ...owner }">{{ owner.nick }} {{ owner.uid || owner.starCode }}</WikiButton>
          <WikiButton class="market-history-remove" :aria-label="'删除历史记录 ' + (owner.uid || owner.starCode)" @click="remember(owner, true)">✕</WikiButton>
        </view>
      </view>
    </view>
    <view v-if="hint" class="market-hint" data-profile-hint aria-live="polite">{{ hint }}</view>
  </view>
</template>
