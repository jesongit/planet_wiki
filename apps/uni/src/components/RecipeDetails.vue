<script setup lang="ts">
import { computed, reactive } from "vue";
import { asset } from "../shared/assets";
import type { Recipe } from "../shared/cooking";
import WikiImage from "./WikiImage.vue";
import CodexFacts from "./CodexFacts.vue";
import IndexPicker from "./IndexPicker.vue";

const props = defineProps<{ recipe: Recipe }>();
const selected = reactive(Object.fromEntries(props.recipe.ingredients.map(slot =>
  [slot.slot, Math.max(0, slot.options.findIndex(option => option.itemId === slot.defaultId))])));
const ingredients = computed(() => props.recipe.ingredients.map(slot => ({
  ...slot, current: slot.options[selected[slot.slot]],
})));
</script>

<template>
  <view class="wiki-stack">
    <view class="section-head"><h2 class="section-title">所需食材</h2></view>
    <text v-if="recipe.exactText" class="wiki-muted">已核对配方 · {{ recipe.exactText }}</text>
    <view v-for="slot in ingredients" :key="slot.slot" class="ingredient-slot-card wiki-spec">
      <text class="wiki-bold">{{ slot.rule }}</text>
      <IndexPicker v-if="slot.options.length > 1" v-model="selected[slot.slot]"
        :options="slot.options.map(option => option.name)" :label="'选择食材：' + slot.rule" />
      <view v-if="slot.current" class="wiki-row">
        <WikiImage v-if="slot.current.icon" loading="lazy" alt="" :src="asset(slot.current.icon)" class="wiki-thumb" mode="aspectFit" />
        <view class="wiki-grow">
          <text>{{ slot.current.name }}</text>
          <view class="wiki-muted">{{ slot.current.source }}</view>
          <text v-if="slot.current.candidate" class="wiki-tag">获取地点待确认</text>
        </view>
      </view>
      <text v-else-if="slot.unverified" class="wiki-muted">可用食材待核实</text>
    </view>
    <view v-if="recipe.codexFacts"><CodexFacts :facts="recipe.codexFacts" /></view>
  </view>
</template>
