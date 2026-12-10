<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { itemQuality } from "../../../../../src/lib/catalog-quality";
import CodexFacts from "../../components/CodexFacts.vue";
import CollectButton from "../../components/CollectButton.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
import WishButton from "../../components/WishButton.vue";
import { asset } from "../../shared/assets";
import { type CookingData, type Recipe } from "../../shared/cooking";
import { loadVersionedData } from "../../shared/data";
import { pageOptions } from "../../shared/routes";

const recipe = ref<Recipe>();
const status = ref<"loading" | "error" | "ready">("loading");
const selected = reactive<Record<number, number>>({});
let id = 0;

const specs = computed(() => {
  const r = recipe.value!;
  return [
    ["体力", r.baseStamina ? "+" + r.baseStamina.points : "未收录"],
    ["品质", itemQuality(r.productQualityRank)?.label ?? "未收录"],
    ["价格", r.price ?? "未收录"],
    ["制作难度", r.clientTierCn], ["口味", r.taste], ["配方编号", r.id],
  ].filter(([, value]) => value !== "");
});
const tags = computed(() => {
  const r = recipe.value!;
  return [...new Set([r.category, r.appliance, r.typeCn, r.regionFlavor].filter(Boolean))] as string[];
});
const wish = computed(() => {
  const { id, name, icon, appliance } = recipe.value!;
  return { kind: "cooking", id: String(id), name, icon, sub: appliance, href: `/cooking/${id}/`, tags: tags.value };
});
const ingredients = computed(() => recipe.value!.ingredients.map(slot => ({
  ...slot, current: slot.options[selected[slot.slot]],
})));

async function load() {
  status.value = "loading";
  await loadVersionedData<CookingData>("cooking").then(({ recipes }) => {
    recipe.value = recipes.find(entry => entry.id === id);
    if (recipe.value) {
      for (const slot of recipe.value.ingredients) {
        selected[slot.slot] = Math.max(0, slot.options.findIndex(option => option.itemId === slot.defaultId));
      }
      uni.setNavigationBarTitle({ title: recipe.value.name });
    }
    status.value = "ready";
  }, () => { status.value = "error"; });
}

onLoad(options => {
  id = Number(pageOptions(options).id);
  load();
});
</script>

<template>
  <WikiShell active="/cooking/">
    <view class="wiki-stack">
      <WikiLink class="wiki-link" href="/cooking/">← 返回烹饪图鉴</WikiLink>
      <text v-if="status === 'loading'" class="wiki-muted">正在读取菜谱…</text>
      <view v-else-if="status === 'error'" class="wiki-row"><text>菜谱加载失败</text><button class="wiki-button" @click="load">重试</button></view>
      <text v-else-if="!recipe">未找到该菜谱</text>
      <template v-else>
        <view class="detail-sheet detail-hero-sheet wiki-stack">
          <view class="detail-hero-grid">
            <view class="detail-hero-media"><view class="thumb-box thumb-xl"><image class="wiki-hero-image" :src="asset(recipe.iconBig || recipe.icon)" mode="aspectFit" /></view></view>
            <view class="detail-hero-info">
              <view class="detail-title-bar"><text class="detail-entry-title wiki-title" role="heading" aria-level="1">{{ recipe.name }}</text></view>
              <text class="wiki-muted">{{ recipe.en }}</text>
              <view class="wiki-tags"><text v-for="tag in tags" :key="tag" class="wiki-tag">{{ tag }}</text></view>
              <view class="wiki-row"><CollectButton kind="cooking" :id="recipe.id" /><WishButton :wish="wish" /></view>
            </view>
          </view>
          <text v-if="recipe.desc" class="storybook-quote">{{ recipe.desc }}</text>
          <view class="kv-grid">
            <view v-for="[label, value] in specs" :key="label" class="kv-item">
              <view class="kv-label">{{ label }}</view><text>{{ value }}</text>
            </view>
          </view>
          <view v-if="recipe.obtain || recipe.rewardGroupsText" class="wiki-muted">菜谱来源 · {{ recipe.obtain || recipe.rewardGroupsText }}</view>
          <view v-if="recipe.effects.length" class="wiki-row">
            <text v-for="(effect, index) in recipe.effects" :key="index" class="wiki-tag">{{ effect.name }}</text>
          </view>
        </view>

        <view class="detail-sheet detail-section wiki-stack">
          <view class="section-head"><h2 class="section-title">所需食材</h2></view>
          <text v-if="recipe.exactText" class="wiki-muted">已核对配方 · {{ recipe.exactText }}</text>
          <view v-for="slot in ingredients" :key="slot.slot" class="ingredient-slot-card wiki-spec">
            <text class="wiki-bold">{{ slot.rule }}</text>
            <picker v-if="slot.options.length > 1" :range="slot.options" range-key="name" :value="selected[slot.slot]"
              @change="selected[slot.slot] = Number($event.detail.value)">
              <view class="wiki-button">选择食材 ▾</view>
            </picker>
            <view v-if="slot.current" class="wiki-row">
              <image v-if="slot.current.icon" :src="asset(slot.current.icon)" class="wiki-thumb" mode="aspectFit" />
              <view class="wiki-grow">
                <text>{{ slot.current.name }}</text>
                <view class="wiki-muted">{{ slot.current.source }}</view>
                <text v-if="slot.current.candidate" class="wiki-tag">获取地点待确认</text>
              </view>
            </view>
            <text v-else-if="slot.unverified" class="wiki-muted">可用食材待核实</text>
          </view>
        </view>
        <view v-if="recipe.codexFacts" class="detail-sheet"><CodexFacts :facts="recipe.codexFacts" /></view>
      </template>
    </view>
  </WikiShell>
</template>
