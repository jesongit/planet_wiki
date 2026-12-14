<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import WikiShell from '../../components/WikiShell.vue';
import WikiButton from '../../components/WikiButton.vue';
import { themes, tags, parseQuestion, candidateGroups, addedGrade } from '../../../../../src/lib/appraisal';

const question = ref('');
const themeId = ref(0);
const tagId = ref(0);
const expanded = ref(false);
const base = ref('');
const real = ref('');
const theme = computed(() => themes.find(t => t.id === themeId.value));
const options = computed(() => tags.filter(t => theme.value?.tagIds.includes(t.id)));
const tag = computed(() => options.value.find(t => t.id === tagId.value));
const groups = computed(() => tag.value ? candidateGroups(tag.value) : []);
const result = computed(() => addedGrade(base.value, real.value));
function select(themeKey = 0, tagKey = 0, text = '') {
  themeId.value = themeKey;
  tagId.value = tagKey;
  question.value = text;
  expanded.value = false;
}
function lookup(text: string) {
  const match = parseQuestion(text);
  select(match.theme?.id, match.tag?.id, text);
}
watch(tagId, () => { base.value = real.value = ''; });

// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

const shareOptions = { path: "/pages/guides/appraisal", title: "梗力查询" };
onShareAppMessage(() => shareCard(shareOptions));
onShareTimeline(() => shareTimeline(shareOptions));
// #endif
</script>

<template>
  <WikiShell active="/guides/appraisal/">
    <view class="pitch">
      <view class="panel">
        <view class="line"><strong>今日收购题目</strong><WikiButton class="action" @click="select()">重置</WikiButton></view>
        <input class="field" :value="question" :placeholder="tag ? '输入其他题目重新查询' : '输入题目，如「怪异的炖菜」'" aria-label="今日收购题目" @input="lookup($event.detail.value)" />
        <view class="pair">
          <WikiButton class="choice" @click="select()">{{ theme?.name || '选择主题' }} ▾</WikiButton>
          <WikiButton class="choice" :disabled="!theme" @click="select(themeId)">{{ tag?.name || '收购标签' }} ▾</WikiButton>
        </view>
        <template v-if="!tag">
          <view class="hint">{{ question ? (theme ? '请确认题目中的收购标签' : '未识别出唯一主题，请手动选择') : theme ? '选择当场收购标签' : '也可以直接点选主题，再选收购标签' }}</view>
          <view class="chips">
            <WikiButton v-for="t in (theme ? options : themes)" :key="t.id" class="chip" @click="theme ? select(themeId, t.id) : select(t.id)">{{ t.name }}</WikiButton>
          </view>
        </template>
      </view>
      <view v-if="tag" class="panel" aria-live="polite">
        <view class="line"><strong>候选选品</strong><text class="hint">共 {{ tag.items.length }} 件 · 品质从高到低</text></view>
        <view v-for="(group, index) in (expanded ? groups : groups.slice(0, 1))" :key="index" class="group">
          <view class="line"><text class="badge">{{ group.grade }}</text><text>{{ index === 0 ? '最高已知品质 · ' : '' }}{{ group.items.length }} 件</text></view>
          <view class="items"><view v-for="item in group.items" :key="item.id" class="item">{{ item.name }}</view></view>
        </view>
        <WikiButton v-if="groups.length > 1" class="choice more" @click="expanded = !expanded">{{ expanded ? '只看最高已知品质' : `查看其余 ${tag.items.length - groups[0].items.length} 件` }}</WikiButton>
        <view class="hint">命中当场标签时，主题契合度为 S。可提交物品以游戏内为准。</view>
      </view>
      <view class="hint">按收购标签和稀有度选品。暂无固定答句和单句分值，同品质物品的成交价可能不同。</view>
      <view class="panel">
        <strong>成交后查梗力加价</strong>
        <view class="pair">
          <input v-model="base" class="field" type="number" placeholder="基准价" aria-label="基准价" />
          <input v-model="real" class="field" type="number" placeholder="成交价" aria-label="成交价" />
        </view>
        <view v-if="result" class="badge">{{ result.percent > 0 ? '+' : '' }}{{ result.percent }}% · 梗力加价 {{ result.grade }}</view>
        <view v-else class="hint">{{ base && real ? '请核对整数价格，基准价须大于零，加价须低于 1000%。' : '低于基准价为 B，持平至加价不足 50% 为 A，加价 50% 至不足 1000% 为 S。' }}</view>
      </view>
    </view>
  </WikiShell>
</template>

<style scoped>
.pitch { max-width: 860px; margin: 0 auto; display: grid; grid-template-columns: minmax(0,1fr); gap: 14px; color: var(--ink); font-size: 15px; line-height: 1.55; }
.panel { padding: 16px; border-radius: 18px; background: var(--paper-card); border: 1px solid var(--line-soft); display: grid; grid-template-columns: minmax(0,1fr); gap: 12px; }
.line,.chips { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.line { justify-content: space-between; }
.pair,.items { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 8px; }
.pitch .field,.pitch .chip,.pitch .choice,.pitch .action { box-sizing: border-box; margin: 0; color: inherit; font: inherit; line-height: 1.4; background: var(--paper-soft); padding: 8px 12px; border: 1px solid var(--line-soft); border-radius: 12px; min-width: 0; min-height: 38px; cursor: pointer; }
.pitch .field { width: 100%; height: 44px; cursor: text; }
.pitch .choice { width: 100%; background: var(--paper-warm); font-weight: 700; }
.pitch .action { background: transparent; border: none; font-size: 14px; color: var(--ink-2); }
.pitch .chip:hover,.pitch .choice:hover { border-color: var(--ink-2); }
.hint { color: var(--ink-2); font-size: 14px; }
.group { font-size: 14px; }
.badge { justify-self: start; padding: 4px 10px; border-radius: 10px; background: #d8efe3; color: #215c49; font-weight: 700; }
.items { margin-top: 10px; }
.item { padding: 10px; border-radius: 10px; background: var(--paper-soft); }
@media (max-width: 619px) { .panel > .hint,.pitch > .hint { padding-right: 30px; } }
@media (min-width: 620px) { .items { grid-template-columns: repeat(4,minmax(0,1fr)); } .panel { padding: 22px; } }
</style>
