<script setup lang="ts">
import { onMounted, ref } from "vue";
import { initProfile, type Publisher } from "../../../../src/scripts/market-shared";
import { NativeInput } from "./NativeControls";

const emit = defineEmits<{ change: [profile: Publisher] }>();
const root = ref<HTMLElement>();
let form: ReturnType<typeof initProfile>;
onMounted(() => {
  form = initProfile(root.value!, profile => emit("change", profile));
  form.refreshSaved();
  emit("change", form.get());
});
defineExpose({
  validate: () => form.validate(),
  showError: (message: string, field: string) => form.showError(message, field),
  save: (profile: Publisher) => form.save(profile),
});
</script>

<template>
  <div ref="root" class="market-profile" data-market-profile>
    <label class="market-field">
      <span class="market-field-label">昵称 <em>选填</em></span>
      <NativeInput class="market-input" type="text" data-profile-field="nick" maxlength="16"
        placeholder="选填，展示给其他谷民" autocomplete="off" />
    </label>
    <label class="market-field">
      <span class="market-field-label">星空码</span>
      <NativeInput class="market-input" type="text" data-profile-field="starCode" maxlength="32"
        placeholder="字母、数字、- 或 _" autocomplete="off" :spellcheck="false" />
    </label>
    <label class="market-field">
      <span class="market-field-label">UID</span>
      <NativeInput class="market-input" type="text" inputmode="numeric" pattern="\d*" data-profile-field="uid" maxlength="20"
        placeholder="游戏内玩家 ID" autocomplete="off" />
    </label>
    <div class="market-history" data-profile-history hidden>
      <span class="market-history-label">历史填写</span>
      <div class="market-history-list" data-profile-history-list />
    </div>
    <p class="market-hint" data-profile-hint aria-live="polite" hidden />
  </div>
</template>
