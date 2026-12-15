<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import WikiButton from '../../components/WikiButton.vue';
import WikiDialog from '../../components/WikiDialog.vue';
import SearchField from '../../components/SearchField.vue';
import { catalogError } from '../../shared/data';
import { loadVersionedData } from './data';
import { groupLetters, readLetters, type Correspondent, type Friends, type Letter } from './letters';

const props = defineProps<{ person: Correspondent; initialQuery?: string }>();
const emit = defineEmits<{ close: [] }>();
const letters = shallowRef<Letter[]>();
const error = ref('');
const query = ref(props.initialQuery ?? '');
const open = ref(0);
const groups = computed(() => groupLetters(letters.value ?? [], query.value));
const count = computed(() => groups.value.reduce((n, group) => n + group.items.length, 0));
function updateQuery(value: string) {
  query.value = value;
  open.value = 0;
}
async function load() {
  error.value = '';
  try { letters.value = await readLetters(props.person, () => loadVersionedData<Friends>('fieldFriends')); }
  catch (reason) { error.value = catalogError(reason, '来信读取失败'); }
}
void load();
</script>

<template>
  <WikiDialog panel="neighbor-letters" :title="person.name + '的来信'" @close="emit('close')">
    <view class="journal-panel letters-panel">
      <view class="journal-panel-header">
        <view class="journal-panel-title-wrap">
          <view class="journal-panel-title-row"><h2>{{ person.name }}的来信</h2></view>
          <view v-if="letters" class="journal-panel-hint" role="status">{{ query.trim() ? '找到' : '共' }} {{ count }} 封信</view>
        </view>
        <WikiButton class="icon-btn" title="关闭来信" aria-label="关闭来信" @click="emit('close')">✕</WikiButton>
      </view>
      <view v-if="error" role="alert">{{ error }} <WikiButton class="filter-quick-link" @click="load">重试</WikiButton></view>
      <text v-else-if="!letters" role="status">正在读取来信…</text>
      <text v-else-if="!letters.length">暂未收录这位友邻的来信。</text>
      <template v-else>
        <SearchField v-if="letters.length > 1 || initialQuery" clearable label="搜索这位友邻的来信" placeholder="搜索场景、标题或正文"
          :model-value="query" @update:model-value="updateQuery" />
        <text class="letters-note">按信中提到的场景分组，可能含剧情。寄送条件与时间以游戏为准。</text>
        <text v-if="!count">没有找到相符的来信。</text>
        <view v-for="group in groups" :key="group.title" class="letter-group">
          <strong class="letter-topic">{{ group.title }}</strong>
          <view v-for="letter in group.items" :key="letter.id" class="letter-sheet">
            <WikiButton class="letter-toggle" :aria-expanded="open === letter.id" @click="open = open === letter.id ? 0 : letter.id">
              <text>{{ letter.label }}</text><text class="letter-action">{{ open === letter.id ? '收起' : '拆信' }}</text>
            </WikiButton>
            <text v-if="open === letter.id" class="letter-body">{{ letter.body }}</text>
          </view>
        </view>
      </template>
    </view>
  </WikiDialog>
</template>

<style scoped>
.letters-panel, .letter-group { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; font-size: 14px; line-height: 1.5; }
.letters-panel { padding-top: 4px; }
.letters-panel .journal-panel-header { position: sticky; top: 0; z-index: 1; padding-top: 10px; background: var(--paper-card); }
.letters-note { font-size: 12px; color: var(--ink-2); }
.letter-group { gap: 5px; }
.letter-topic { font-size: 13px; color: var(--ink-2); }
.letter-sheet { background: var(--paper-soft); border-radius: 12px; padding: 0 12px; overflow-wrap: anywhere; }
.letter-toggle { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 8px; text-align: left; margin: 0; border: none; background: transparent; padding: 9px 0; cursor: pointer; color: var(--ink); font-size: 14px; font-weight: 700; line-height: 1.5; white-space: normal; }
.letter-toggle::after { border: none; }
.letter-action { color: var(--green-dark); font-size: 12px; flex: none; }
.letter-body { display: block; border-top: 1px dashed var(--line-strong); padding: 8px 0 12px; white-space: pre-wrap; line-height: 1.85; }
</style>
