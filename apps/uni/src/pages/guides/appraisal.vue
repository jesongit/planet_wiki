<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import WikiShell from '../../components/WikiShell.vue';
import WikiButton from '../../components/WikiButton.vue';
import SearchField from '../../components/SearchField.vue';
import WikiImage from '../../components/WikiImage.vue';
import WikiLink from '../../components/WikiLink.vue';
import { asset } from '../../shared/assets';
import { candidateIcon } from './appraisal-icons';
import { pageOptions } from '../../shared/routes';
import { themes, tags, parseQuestion, candidateGroups, addedGrade } from '../../../../../src/lib/appraisal';
import { candidateHref } from '../../../../../src/components/appraisal/candidate';

const question = ref('');
const themeId = ref(0);
const tagId = ref(0);
const itemId = ref(0);
const base = ref('');
const real = ref('');
const theme = computed(() => themes.find(t => t.id === themeId.value));
const tag = computed(() => tags.find(t => t.id === tagId.value));
const item = computed(() => tag.value?.items.find(i => i.id === itemId.value));
const choices = computed(() => item.value ? themes.filter(t => t.tagIds.includes(tagId.value)) :
  theme.value ? tags.filter(t => theme.value!.tagIds.includes(t.id)) : themes);
const groups = computed(() => theme.value && tag.value ? candidateGroups(tag.value).map(group => ({
  tier: group.quality?.tier ?? 'unknown',
  label: group.quality ? `${group.quality.label}品质 · ${group.grade}` : group.grade,
  items: group.items.map(({ id, name }) => {
    const icon = candidateIcon(id);
    return { id, name, href: candidateHref(id), icon: icon ? asset(icon) : undefined };
  }),
})) : []);
const result = computed(() => addedGrade(base.value, real.value));
function select(themeKey = 0, tagKey = 0, text = '') {
  itemId.value = 0;
  themeId.value = themeKey;
  tagId.value = tagKey;
  question.value = text;
}
function lookup(text: string) {
  const match = parseQuestion(text);
  select(match.theme?.id, match.tag?.id, text);
}
function choose(id: number) {
  if (item.value) themeId.value = id;
  else if (theme.value) select(themeId.value, id);
  else select(id);
}
onLoad(options => {
  const id = pageOptions(options).item;
  if (!id || !/^[1-9]\d{0,6}$/.test(id)) return;
  const match = tags.find(t => t.items.some(i => i.id === Number(id)));
  if (match) { itemId.value = Number(id); tagId.value = match.id; }
});
watch([themeId, tagId], () => { base.value = real.value = ''; });

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from '@dcloudio/uni-app';
import { shareCard, shareTimeline } from '../../shared/weixin-share';
const shareOptions = () => ({ path: '/pages/guides/appraisal', title: '梗力查询', query: { item: item.value?.id } });
onShareAppMessage(() => shareCard(shareOptions()));
onShareTimeline(() => shareTimeline(shareOptions()));
// #endif
</script>

<template>
  <WikiShell active="/guides/appraisal/">
    <view class="section-head"><h1 class="section-title">梗力查询</h1></view>
    <view class="toolbar filter-panel catalog-filter-panel">
      <view class="filter-search-row" :class="{ 'has-query': question }">
        <SearchField class="filter-search-box" label="今日收购题目" placeholder="输入题目，如「怪异的炖菜」" clearable
          :model-value="question" @update:model-value="lookup" @submit="lookup" />
        <view class="filter-quick-tools">
          <WikiButton v-if="question || theme || tag" class="filter-reset-btn" @click="select()">重置筛选</WikiButton>
          <text class="count-badge">{{ tag ? `共 ${tag.items.length} 件` : `${choices.length} 个${theme ? '标签' : '主题'}` }}</text>
        </view>
      </view>
      <view class="filter-panel-rows">
        <view v-if="item" class="filter-group-row"><text class="filter-group-label">选品</text><strong>{{ item.name }} · {{ tag?.name }}</strong></view>
        <view v-else-if="theme" class="filter-group-row">
          <text class="filter-group-label">主题</text>
          <WikiButton class="filter-pill active" @click="select()">{{ theme.name }} ×</WikiButton>
          <WikiButton v-if="tag" class="filter-pill active" @click="select(themeId)">{{ tag.name }} ×</WikiButton>
        </view>
        <view v-if="item || !tag" class="filter-group-row">
          <text class="filter-group-label">{{ item || !theme ? '主题' : '收购标签' }}</text>
          <view class="filter-group-pills">
            <WikiButton v-for="t in choices" :key="t.id" class="filter-pill" :class="{ active: item && themeId === t.id }"
              :aria-pressed="!!item && themeId === t.id" @click="choose(t.id)">{{ t.name }}</WikiButton>
          </view>
        </view>
      </view>
      <text v-if="!groups.length" class="wiki-muted">{{ item ? '选择适用主题，查看同标签选品。' : theme ? '请选择收购标签。' : question ? '未识别出唯一主题，请手动选择。' : '输入收购题目，或依次选择主题和收购标签。' }}</text>
    </view>
    <section v-if="groups.length" aria-live="polite">
      <view class="section-head"><h2 class="section-title">候选选品</h2></view>
      <view v-for="group in groups" :key="group.tier" class="candidate-group">
        <view class="section-title-group"><strong>{{ group.label }}</strong><text class="portal-count-pill">{{ group.items.length }} 件</text></view>
        <view class="mat-list candidate-list">
          <WikiLink v-for="candidate in group.items" :key="candidate.id" :href="candidate.href"
            class="mat-pill candidate" :class="['tier-' + group.tier, { 'candidate-current': candidate.id === itemId }]"
            :aria-current="candidate.id === itemId ? 'true' : undefined">
            <WikiImage v-if="candidate.icon" class="candidate-icon" :src="candidate.icon" mode="aspectFit" loading="lazy" alt="" />
            <text v-else class="candidate-icon candidate-missing" aria-hidden="true">◇</text>
            <text>{{ candidate.name }}</text>
          </WikiLink>
        </view>
      </view>
      <p class="wiki-muted">命中当场标签时主题契合度为 S。同品质成交价可能不同，实际可提交物品以游戏内为准。</p>
    </section>
    <view class="section-head"><h2 class="section-title">成交后查梗力加价</h2></view>
    <view class="card wiki-card">
      <view class="prices">
        <input v-model="base" class="market-input" type="number" placeholder="基准价" aria-label="基准价" />
        <input v-model="real" class="market-input" type="number" placeholder="成交价" aria-label="成交价" />
      </view>
      <strong v-if="result" class="tag tag-green">{{ result.percent > 0 ? '+' : '' }}{{ result.percent }}% · 梗力加价 {{ result.grade }}</strong>
      <text v-else class="wiki-muted">{{ base && real ? '请核对整数价格，基准价须大于零，加价须低于 1000%。' : '低于基准价为 B，持平至加价不足 50% 为 A，加价 50% 至不足 1000% 为 S。' }}</text>
    </view>
  </WikiShell>
</template>

<style scoped>
.prices { display: flex; gap: 8px; margin-bottom: 8px; }
.prices .market-input { flex: 1; min-width: 0; }
.candidate-group { margin-bottom: 16px; }
.candidate-list { margin-top: 8px; }
.candidate { min-height: 38px; min-width: 0; box-sizing: border-box; padding: 5px 10px; overflow-wrap: anywhere; text-decoration: none; }
.candidate-icon { flex: none; width: 26px; height: 26px; }
.candidate-missing { text-align: center; line-height: 26px; background: var(--paper-card); border-radius: 50%; }
.candidate.tier-white { background: var(--paper-card); border-color: var(--tier-gray); }
.candidate.tier-unknown { border: 1px dashed var(--tier-gray); color: var(--ink-2); }
.candidate.candidate-current { box-shadow: inset 0 0 0 2px currentColor; }
</style>
