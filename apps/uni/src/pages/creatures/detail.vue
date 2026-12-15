<script setup lang="ts">
import WikiButton from "../../components/WikiButton.vue";
import ItemUsesButton from "../../components/ItemUsesButton.vue";
import ItemUsesDialog from "../../components/ItemUsesDialog.vue";
import WikiImage from "../../components/WikiImage.vue";
import ZoomPhoto from "../../components/ZoomPhoto.vue";
import { computed, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import CreaturePortrait from "./CreaturePortrait.vue";
import CreatureActions from "./CreatureActions.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";
import {
  codexResearchNote, creatureDetail, creatureSpecs, shortHabitat, shortRegion, type Creature,
} from "../../shared/creatures";
import { catalogError, loadVersionedData } from "../../shared/data";
import { creatureDetailUrl, creatureIndexUrl, pageOptions } from "../../shared/routes";

const id = ref(0);
const useId = ref(0);
const creatures = ref<(Creature & { fishPrice?: number; hasAppraisal?: true })[]>([]);
const loading = ref(true);
const error = ref("");
const animal = computed(() => creatures.value.find(item => item.id === id.value));
const detail = computed(() => animal.value && creatureDetail(animal.value, creatures.value));
const facts = computed(() => animal.value?.codexFacts?.specs.filter(([label]) => label !== "所属套组") ?? []);
const suite = computed(() => animal.value?.codexFacts?.specs.find(([label]) => label === "所属套组")?.[1]);

async function load() {
  loading.value = true;
  error.value = "";
  await loadVersionedData<Creature[]>("creatures").then(result => { creatures.value = result; }, reason => { error.value = catalogError(reason, "动物数据加载失败"); });
  loading.value = false;
  if (animal.value) uni.setNavigationBarTitle({ title: animal.value.name + "捕捉攻略 · 星布谷星笺" });
}

onLoad(options => {
  id.value = Number(pageOptions(options).id);
  load();
});

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

function shareOptions() {
  const entry = animal.value;
  const shareId = entry?.id ?? id.value;
  if (!Number.isSafeInteger(shareId) || shareId <= 0) return { path: "/pages/creatures/index", title: "动物图鉴" };
  const image = entry?.iconBig || entry?.icon;
  return {
    path: "/pages/creatures/detail", title: entry ? entry.name + "捕捉攻略" : "动物详情",
    query: { id: shareId }, imageUrl: image ? asset(image) : undefined,
  };
}
onShareAppMessage(() => shareCard(shareOptions()));
onShareTimeline(() => shareTimeline(shareOptions()));
// #endif
</script>

<template>
  <WikiShell active="/creatures/">
  <view class="creature-page">
    <view class="back" :class="{ 'sr-only': detail }">
      <WikiLink class="creature-link back-link" :href="creatureIndexUrl">← 返回动物图鉴</WikiLink>
    </view>
    <text v-if="loading">正在读取动物详情…</text>
    <view v-else-if="error">
      <text>{{ error }}</text>
      <WikiButton class="btn btn-sm" @click="load">重试</WikiButton>
    </view>
    <text v-else-if="!animal">未找到该动物</text>
    <template v-else-if="detail">
      <article class="detail-sheet detail-hero-sheet">
        <view class="detail-hero-grid">
          <view class="detail-hero-media">
            <CreaturePortrait large :id="animal.id" :name="animal.name" :icon="animal.iconBig || animal.icon" />
          </view>
          <view class="detail-hero-info">
            <view class="detail-title-bar">
              <h1 class="detail-entry-title">{{ animal.name }}</h1>
              <text v-if="animal.en" class="detail-entry-en">{{ animal.en }}</text>
              <view class="detail-action-bar">
                <CreatureActions :name="animal.name" :id="animal.id" :scores="animal.codexStarScores?.totals" :outside-codex="!animal.inHomepageCodex">
                  <ItemUsesButton :id="animal.id" @open="useId = $event" />
                </CreatureActions>
              </view>
            </view>
            <view class="card-meta">
              <text v-for="(tag, index) in detail.tags" :key="tag" class="tag"
                :class="['tag-blue', 'tag-gold', 'tag-green', 'tag-purple'][index % 4]">{{ tag }}</text>
              <text v-if="animal.fishPrice != null" class="tag tag-gold">基础售价 {{ animal.fishPrice }} 碎钱</text>
              <WikiLink v-else-if="animal.cat === '海鱼' || animal.cat === '河鱼'" class="tag tag-link" :href="`/guides/economy/?id=${animal.id}`">查基础售价</WikiLink>
              <WikiLink v-if="animal.hasAppraisal" class="tag tag-link" :href="`/guides/appraisal/?item=${animal.id}`">查梗力</WikiLink>
              <WikiLink class="tag tag-link" :href="creatureIndexUrl">← 返回动物图鉴</WikiLink>
            </view>
            <blockquote v-if="animal.desc" class="storybook-quote">{{ animal.desc }}</blockquote>
            <view class="kv-grid">
              <view v-for="[label, value] in creatureSpecs(animal)" :key="label" class="kv-item">
                <view class="kv-label">{{ label }}</view><view class="kv-val">{{ value }}</view>
              </view>
            </view>
          </view>
        </view>

      <section v-if="detail.exhibition || detail.scientificName" class="detail-section">
        <h3>{{ detail.exhibitionTitle }}</h3>
        <text v-if="animal.exhibitionReused" class="creature-tag">多种生物共用这段介绍</text>
        <p v-if="detail.exhibition" class="detail-text">{{ detail.exhibition }}</p>
        <p v-if="detail.scientificName" class="kv-label">学名：{{ detail.scientificName }}</p>
      </section>

      <section v-if="animal.codexFacts || detail.itemDescription" class="detail-section">
        <h3>拾光收藏</h3>

        <div v-if="facts.length" class="kv-grid">
          <div v-for="[label, value] in facts" :key="label" class="kv-item"><div class="kv-label">{{ label }}</div>
            <div class="kv-val codex-fact-lines"><span v-for="line in value.split('；')" :key="line">{{ line }}</span></div>
          </div>
        </div>
        <div v-if="suite" class="card-meta codex-fact-suite"><span class="kv-label">所属套组</span><span class="tag tag-xs tag-purple">{{ suite }}</span></div>
        <template v-if="animal.codexFacts">
          <ul v-if="animal.codexFacts.objectives.length" class="detail-text codex-fact-list"><li><strong>研究课题</strong></li>
            <li v-for="line in animal.codexFacts.objectives" :key="line">{{ line }}</li></ul>
          <p v-if="animal.codexFacts.objectives.length || animal.codexFacts.milestones.length" class="detail-text codex-fact-note">{{ codexResearchNote }}</p>
          <ul v-if="animal.codexFacts.milestones.length" class="detail-text codex-fact-list"><li><strong>课题档位</strong></li>
            <li v-for="line in animal.codexFacts.milestones" :key="line">{{ line }}</li></ul>
          <ul v-if="animal.codexFacts.researchPools.length" class="detail-text codex-fact-list"><li><strong>研究配置引用的奖励池</strong></li>
            <li v-for="line in animal.codexFacts.researchPools" :key="line">{{ line }}</li></ul>
        </template>
        <view v-if="detail.itemDescription" class="creature-copy">{{ detail.itemDescription }}</view>
      </section>

      <section v-if="animal.gallery" class="detail-section">
        <h3>{{ detail.galleryTitle }}</h3>
        <view v-if="animal.galleryReferencedItemId" class="reference">
          <text>原包引用另一生物</text>
          <WikiLink class="creature-link" :href="creatureDetailUrl(animal.galleryReferencedItemId)">{{ animal.galleryReferencedItemId }}</WikiLink>
          <text>的资源路径。</text>
        </view>
        <view class="photo-frame-wrap">
          <ZoomPhoto image-class="wiki-plate" :path="animal.gallery" :alt="animal.galleryReferencedItemId ? `展陈配置引用图 ${animal.galleryReferencedItemId}` : animal.name + '图鉴实景'" />
        </view>
      </section>
      </article>

      <section v-if="detail.related.length" class="wiki-section">
        <view class="section-head">
          <h2 class="section-title">相关生物</h2>
          <WikiLink class="today-block-link" :href="creatureIndexUrl">返回动物图鉴 →</WikiLink>
        </view>
        <view class="related-chip-grid">
        <WikiLink v-for="entry in detail.related" :key="entry.id" :href="creatureDetailUrl(entry.id)" class="related-mini-card">
          <view v-if="entry.icon" class="thumb-box thumb-sm"><WikiImage loading="lazy" :src="asset(entry.icon)" class="catalog-icon" alt="" mode="aspectFit" /></view>
          <view class="related-mini-meta">
            <strong>{{ entry.name }}</strong>
            <view class="creature-muted">{{ shortHabitat(entry.habitat) || shortRegion(entry.region) }} · {{ entry.time }}</view>
          </view>
        </WikiLink>
        </view>
      </section>
    </template>
  </view>
  <ItemUsesDialog v-if="useId" :id="useId" @close="useId = 0" />
  </WikiShell>
</template>

<style scoped>
.back { margin-bottom: 10px; }
.reference { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 8px; }
.codex-fact-lines { display: grid; gap: 3px; }
.codex-fact-suite { margin-top: 10px; align-items: center; }
.codex-fact-suite .kv-label { margin: 0; }
.codex-fact-list { margin-top: 12px; padding-left: 18px; list-style: disc; display: grid; gap: 3px; }
.codex-fact-list strong { color: var(--ink); }
.codex-fact-note { margin-top: 8px; font-size: 12.5px; color: var(--ink-muted); }
</style>
