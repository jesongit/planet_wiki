<script setup lang="ts">
defineOptions({ options: { virtualHost: true } });
import { computed, onMounted, ref } from "vue";
import type { ConsignmentItem, ConsignmentInput, ConsignmentStars } from "../../../../../src/lib/consignment";
import { itemQuality } from "../../../../../src/lib/catalog-quality";
import { asset } from "../../shared/assets";
// #ifdef H5
import { updateConsignment } from "../../shared/market-api";
// #endif
import { MarketApiError, publishConsignments, type OwnedConsignment } from "../../shared/market-api";
import MarketCombobox from "./MarketCombobox.vue";
import MarketDialog from "./MarketDialog.vue";
import MarketProfileFields from "./MarketProfileFields.vue";
import WikiButton from "../../components/WikiButton.vue";
import WikiImage from "../../components/WikiImage.vue";
import MarketInput from "../../components/MarketInput.vue";
import MarketRange from "./MarketRange.vue";

const props = defineProps<{ items: readonly ConsignmentItem[]; period: string; editing?: OwnedConsignment }>();
const emit = defineEmits<{ close: []; published: [listings: OwnedConsignment[]]; refresh: [] }>();
const profile = ref<InstanceType<typeof MarketProfileFields>>();
const picker = ref<InstanceType<typeof MarketCombobox>>();
const category = ref("作物果实");
const available = computed(() => props.items.filter(item => item.category !== '创想卡' && item.category !== '新春福袋用'));
const categories = computed(() => [...new Set(available.value.map(item => item.category))].sort((a, b) => a.localeCompare(b, "zh-CN")));
const options = computed(() => available.value.filter(item => item.category === category.value)
  .map(item => ({ value: item.id, label: item.name, icon: item.icon, qualityRank: item.qualityRank })));
const error = ref("");
const busy = ref(false);

function selectCategory(value: string) {
  category.value = value;
  picker.value?.focus();
}

// 目录由 loadVersionedData 加载，避免在小程序包中再引入静态寄售目录。
// 价格取整规则与 src/lib/consignment.ts 的 getConsignmentPriceRange 一致。
function priceRange(base: number, stars: ConsignmentStars | null) {
  const price = stars === 2 ? Math.floor(base * 11 / 10) : stars === 3 ? Math.floor((base * 13 + 4) / 10) : base;
  return { min: Math.ceil(price / 2), max: Math.floor(price * 3 / 2), price };
}
let nextKey = 0;
function createRow(item: ConsignmentItem, previous?: ConsignmentInput) {
  const stars = previous?.stars ?? item.stars[0] ?? null;
  const range = priceRange(item.basePrice, stars);
  return { key: nextKey++, item, stars, range, quantity: previous?.quantityMin ?? 1,
    price: previous?.priceMin ?? range.price, size: String(previous?.size ?? ''), shiny: previous?.shiny ?? false };
}
type Row = ReturnType<typeof createRow>;
const rows = ref<Row[]>([]);
const submitted = ref(false);
function setStars(row: Row, rank: ConsignmentStars) {
  const range = priceRange(row.item.basePrice, rank);
  row.price = row.price === row.range.price ? range.price : Math.max(range.min, Math.min(range.max, row.price));
  row.stars = rank;
  row.range = range;
}
function sizeError(row: Row) {
  const bounds = row.item.size;
  if (!bounds) return '';
  if (!row.size.trim()) return submitted.value ? '请填写尺寸' : '';
  const value = Number(row.size);
  if (!Number.isFinite(value) || value < bounds.min || value > bounds.max) return '尺寸须在 ' + bounds.min + '–' + bounds.max + ' ' + bounds.unit + ' 之间';
  return Number(value.toFixed(2)) === value ? '' : '尺寸最多保留两位小数';
}
function sizeTag(row: Row) {
  const bounds = row.item.size;
  if (!bounds || bounds.min === bounds.max || !row.size || sizeError(row)) return '';
  return Number(row.size) === bounds.min ? 'MIN' : Number(row.size) === bounds.max ? 'MAX' : '';
}
function addItem(id: number) {
  if (rows.value.length >= 30) { error.value = '单次最多发布 30 条寄售'; return; }
  const item = available.value.find(row => row.id === id);
  if (item) rows.value.push(createRow(item));
  error.value = '';
}
function removeRow(index: number) {
  rows.value.splice(index, 1);
  picker.value?.focus();
}
onMounted(() => {
  if (!props.editing) return;
  const item = available.value.find(row => row.id === props.editing?.entry.itemId);
  if (item) rows.value.push(createRow(item, props.editing.entry));
});

async function submit() {
  if (busy.value) return;
  error.value = "";
  const owner = props.editing?.profile ?? profile.value?.validate();
  if (!owner) return;
  if (!rows.value.length) {
    error.value = "请先选择寄售物品";
    picker.value?.focus();
    return;
  }
  submitted.value = true;
  const invalid = rows.value.find(row => sizeError(row));
  if (invalid) { error.value = invalid.item.name + ' ' + sizeError(invalid); return; }
  const entries = rows.value.map(row => ({ itemId: row.item.id, quantityMin: row.quantity, quantityMax: row.quantity,
    priceMin: row.price, priceMax: row.price, stars: row.stars, size: row.item.size ? Number(row.size) : null, shiny: row.shiny }));
  busy.value = true;
  try {
    if (props.editing) {
      // #ifdef H5
      if (!props.editing.editToken) throw new Error('缺少修改凭证');
      const { listing } = await updateConsignment(props.editing, entries[0]);
      emit("published", [{ ...listing, editToken: props.editing.editToken }]);
      // #endif
    } else {
      const { listings } = await publishConsignments({ period: props.period, profile: owner, entries });
      profile.value?.save(owner);
      emit("published", listings);
    }
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "寄售请求失败";
    if (profile.value && cause instanceof MarketApiError && cause.field && ["nick", "starCode", "uid"].includes(cause.field)) {
      profile.value?.showError(message, cause.field);
    } else {
      error.value = message;
    }
    if (cause instanceof MarketApiError && cause.code === "PERIOD_CHANGED") emit("refresh");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <MarketDialog panel="market-consignment-publish" :title="editing ? '修改寄售' : '发布寄售'" hint="搜索商品，选择可售数量和单价。" :busy="busy" @close="emit('close')">
    <view v-if="editing" class="journal-panel-hint">{{ [editing.profile.nick, editing.profile.starCode, editing.profile.uid].filter(Boolean).join(' · ') }}</view>
    <MarketProfileFields v-else ref="profile" />
    <view v-if="!editing" class="market-consignment-picker">
      <view class="filter-group-pills" role="group" aria-label="寄售商品分类">
        <WikiButton v-for="option in categories" :key="option" type="button" class="filter-pill"
          :class="{ active: category === option }" :aria-pressed="category === option" @click="selectCategory(option)">{{ option === 'Diy素材' ? '其他' : option }}</WikiButton>
      </view>
      <MarketCombobox ref="picker" :items="options" :max-results="available.length" label="选择寄售物品" placeholder="搜索物品名或拼音首字母…" name-only @select="addItem" />
    </view>
    <view class="market-consignment-editor">
      <view v-for="(row, index) in rows" :key="row.key" class="market-consignment-entry">
        <view class="market-consignment-entry-head">
          <view class="market-consignment-title">
            <view v-if="row.item.icon" class="market-quality-icon market-consignment-icon" :data-icon-tier="itemQuality(row.item.qualityRank)?.tier">
              <WikiImage class="market-orb-image" :src="asset(row.item.icon)" mode="aspectFit" loading="lazy" alt="" />
            </view>{{ row.item.name }}
          </view>
          <text class="market-consignment-value">{{ row.quantity.toLocaleString('zh-CN') }} 个</text>
          <text class="market-consignment-value">{{ row.price.toLocaleString('zh-CN') }} 碎钱</text>
          <WikiButton v-if="!editing" class="icon-btn market-consignment-remove" :aria-label="'移除 ' + row.item.name" @click="removeRow(index)">✕</WikiButton>
        </view>
        <view v-if="row.item.kind === 'creature'" class="market-consignment-creature">
          <view v-if="row.item.size" class="market-consignment-size">
            <MarketInput v-model="row.size" decimal :aria-invalid="!!sizeError(row)" :aria-label="row.item.name + ' 尺寸（' + row.item.size.unit + '）'"
              :placeholder="row.item.size.min + '–' + row.item.size.max + ' ' + row.item.size.unit" />
            <text v-if="sizeTag(row)" class="tag tag-blue market-consignment-size-tag">{{ sizeTag(row) }}</text>
            <text v-if="sizeError(row)" class="market-consignment-size-error" aria-live="polite">{{ sizeError(row) }}</text>
          </view>
          <view class="market-consignment-traits">
            <view class="creature-stars rating-stars creature-rating-stars" role="group" :aria-label="'星级 · 当前 ' + row.stars + ' 星'">
              <WikiButton v-for="rank in row.item.stars" :key="rank" class="entry-icon-btn creature-star" :title="rank + ' 星'" :aria-label="rank + ' 星'"
                :aria-pressed="rank <= (row.stars ?? 0)" :class="{ active: rank <= (row.stars ?? 0) }" @click="setStars(row, rank)"><text class="market-star">★</text></WikiButton>
            </view>
            <WikiButton v-if="row.item.shiny" class="btn-storybook market-consignment-shiny" :aria-pressed="row.shiny" :class="{ active: row.shiny }" @click="row.shiny = !row.shiny">焕彩</WikiButton>
          </view>
        </view>
        <view class="market-consignment-ranges">
          <MarketRange v-model="row.quantity" :min="1" :max="row.item.quantityMax" :name="row.item.name" label="数量" unit="个" />
          <MarketRange v-model="row.price" :min="row.range.min" :max="row.range.max" :name="row.item.name" label="单价" unit="碎钱" />
        </view>
      </view>
    </view>
    <view class="market-actions">
      <WikiButton class="btn-storybook btn-storybook-yellow" type="button" :disabled="busy" @click="submit">{{ busy ? '提交中…' : editing ? '保存修改' : '发布寄售' }}</WikiButton>
      <view class="market-status" role="status">{{ error }}</view>
    </view>
  </MarketDialog>
</template>

<style scoped>
.market-status { color: var(--coral-ink); }
</style>
