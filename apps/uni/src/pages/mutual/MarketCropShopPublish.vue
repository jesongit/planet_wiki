<script setup lang="ts">
defineOptions({ options: { virtualHost: true } });
import { computed, nextTick, ref } from "vue";
import { quotedCropOptions } from "../../../../../src/lib/market-crop-options.ts";
import type { CropConflict } from "../../../../../functions/_lib/merge";
import { identityKey } from "../../../../../functions/_lib/merge";
import type { CropPost, MarketCatalog, Publisher, ShopPost } from "../../../../../functions/_lib/types";
import { LIMITS } from "../../../../../functions/_lib/validate";
import { itemQuality } from "../../../../../src/lib/catalog-quality";
import { asset } from "../../shared/assets";
import WikiImage from "../../components/WikiImage.vue";
import WikiButton from "../../components/WikiButton.vue";
import IndexPicker from "../../components/IndexPicker.vue";
import MarketInput from "../../components/MarketInput.vue";
import { MarketApiError, publishCrops, publishShop } from "../../shared/market-api";
import MarketCombobox from "./MarketCombobox.vue";
import MarketDialog from "./MarketDialog.vue";
import MarketProfileFields from "./MarketProfileFields.vue";

type ShopItem = MarketCatalog["shop"]["items"][number];
const props = defineProps<{ crops: boolean; catalog: MarketCatalog; posts: CropPost[]; period?: string; shop: ShopItem[] }>();
const emit = defineEmits<{ close: []; published: [post: CropPost | ShopPost] }>();
const profileForm = ref<InstanceType<typeof MarketProfileFields>>();
const picker = ref<InstanceType<typeof MarketCombobox>>();
const profile = ref<Publisher>();
const error = ref("");
const busy = ref(false);
const cropRows = ref<{ cropId: number; value: string }[]>([]);
const selected = ref<{ itemId: number; inside: boolean }[]>([]);
const shelf = ref("");
const shelves = computed(() => [...new Set(props.shop.flatMap(item => item.tabs))]);
const mine = computed(() => profile.value && props.posts.find(post => post.period === props.period && identityKey(post.profile) === identityKey(profile.value!)));
const label = computed(() => props.crops ? mine.value ? "更新我的菜价" : "发布菜价" : "发布商品");
const cropsById = new Map(props.catalog.crops.crops.map(crop => [crop.cropId, crop]));
const quoted = computed(() => quotedCropOptions(props.catalog.crops.crops, props.posts, props.period ?? ""));
const available = ({ cropId }: { cropId: number }) => quoted.value.has(cropId);
const productsById = new Map(props.shop.map(item => [item.itemId, item]));
const options = computed(() => props.crops ? [...quoted.value.values()]
  .filter(option => !cropRows.value.some(row => row.cropId === option.value))
  : props.shop.filter(item => (!shelf.value || item.tabs.includes(shelf.value)) && !selected.value.some(row => row.itemId === item.itemId))
    .map(item => ({ value: item.itemId, label: item.name, icon: item.icon, qualityRank: item.qualityRank })));

const replacement = ref<{ body: Parameters<typeof publishCrops>[0]; conflicts: CropConflict[]; message: string }>();
const prices = ref<InstanceType<typeof MarketInput>[]>([]);
function focusPrice(id: number) {
  prices.value?.find?.(input => input?.cropId === id)?.focus();
}
const shelfLabels = computed(() => ['全部货架', ...shelves.value]);

function removeCrop(id: number) {
  cropRows.value = cropRows.value.filter(item => item.cropId !== id);
}
function removeProduct(id: number) {
  selected.value = selected.value.filter(item => item.itemId !== id);
}
// 只在当前弹窗内保留各身份的草稿。清空过的草稿也不能重新预填。
const drafts = new Map<string, typeof cropRows.value>();
function loadProfile(value: Publisher) {
  const previous = profile.value && identityKey(profile.value);
  const next = identityKey(value);
  profile.value = value;
  if (!props.crops || previous === next) return;
  if (previous !== undefined) drafts.set(previous, cropRows.value);
  replacement.value = undefined;
  error.value = '';
  const rows = drafts.get(next) ?? (mine.value?.entries ?? []).map(({ cropId, price }) => ({ cropId, value: String(price) }));
  cropRows.value = rows.filter(available);
}

function currentOwner(owner: Publisher) {
  return profile.value && identityKey(profile.value) === identityKey(owner);
}

function bounds(id: number) {
  const crop = cropsById.get(id)!;
  return { min: crop.priceMin ?? props.catalog.crops.priceMin, max: crop.priceMax ?? props.catalog.crops.priceMax };
}

async function choose(id: number) {
  error.value = "";
  if (!props.crops) {
    if (selected.value.length >= LIMITS.shopItemsMax) error.value = `单次最多提交 ${LIMITS.shopItemsMax} 件商品`;
    else selected.value.push({ itemId: id, inside: false });
    return;
  }
  if (!options.value.some(option => option.value === id)) return;
  if (cropRows.value.length >= LIMITS.cropEntriesMax) {
    error.value = `单次最多提交 ${LIMITS.cropEntriesMax} 条报价`;
    return;
  }
  cropRows.value.push({ cropId: id, value: "" });
  await nextTick();
  focusPrice(id);
}

async function request(send: () => Promise<CropPost | ShopPost | undefined>, owner: Publisher) {
  busy.value = true;
  error.value = "";
  try {
    const post = await send();
    if (!post) return;
    profileForm.value?.save(owner);
    emit("published", post);
  } catch (cause) {
    if (cause instanceof MarketApiError && cause.field && ["nick", "starCode", "uid"].includes(cause.field)) {
      profileForm.value?.showError(cause.message, cause.field);
    } else {
      error.value = cause instanceof Error ? cause.message : "操作没有成功，请稍后再试";
    }
  } finally {
    busy.value = false;
  }
}

function checkCrops(rows: { cropId: number }[], period = props.period) {
  if (period && period === props.period && rows.every(available)) return true;
  error.value = "菜价榜单已更新，请重新选择本时段有报价的作物";
  return false;
}

function submit() {
  if (busy.value || replacement.value) return;
  error.value = "";
  const owner = profileForm.value?.validate();
  if (!owner) return;
  if (!props.crops) {
    if (!selected.value.length) {
      error.value = "请至少添加一件商品";
      picker.value?.focus();
      return;
    }
    const items = selected.value.map(row => ({ ...row }));
    void request(async () => (await publishShop({ profile: owner, items })).post, owner);
    return;
  }
  if (!currentOwner(owner)) {
    loadProfile(owner);
    error.value = '发布身份已切换，请核对报价后重新提交';
    return;
  }
  if (!cropRows.value.length) {
    error.value = "先选择作物并填写菜价";
    picker.value?.focus();
    return;
  }
  if (!checkCrops(cropRows.value)) return;
  const invalid = cropRows.value.find(({ cropId, value }) => {
    const { min, max } = bounds(cropId);
    return !/^\d+$/.test(value) || Number(value) < min || Number(value) > max;
  });
  if (invalid) {
    const { min, max } = bounds(invalid.cropId);
    error.value = `「${cropsById.get(invalid.cropId)!.name}」的价格请填 ${min}–${max} 的整数`;
    focusPrice(invalid.cropId);
    return;
  }
  const body = { profile: owner, period: props.period, entries: cropRows.value.map(({ cropId, value }) => ({ cropId, price: Number(value) })) };
  void request(async () => {
    try {
      return (await publishCrops(body)).post;
    } catch (cause) {
      if (!(cause instanceof MarketApiError) || cause.status !== 409 || cause.code !== "REPLACE_CONFIRM") throw cause;
      if (!currentOwner(owner)) return undefined;
      replacement.value = { body, conflicts: cause.conflicts ?? [], message: cause.message };
      return undefined;
    }
  }, owner);
}

function confirmReplacement() {
  const body = replacement.value?.body;
  if (!body || busy.value || !currentOwner(body.profile)) return;
  replacement.value = undefined;
  if (!checkCrops(body.entries, body.period)) return;
  void request(async () => (await publishCrops({ ...body, confirmReplace: true })).post, body.profile);
}
</script>

<template>
  <MarketDialog :panel="crops ? 'market-publish-crops' : 'market-publish-shop'"
    :title="crops ? '发布我的菜价' : '发布商品'" :busy="busy"
    :hint="crops ? '只能选择本时段已有报价的作物' : '把今天你家格连商店上架的商品晒出来，别人按 UID 找你买'" @close="emit('close')">
    <MarketProfileFields ref="profileForm" @change="loadProfile" />
    <view class="market-editor">
      <view v-if="crops && !options.length" class="wiki-muted">{{ cropRows.length ? '本时段有报价的作物已全部添加' : '本时段暂无可发布的作物' }}</view>
      <view v-else class="market-publish-picker" :class="{ 'with-shelf': !crops }">
        <MarketCombobox ref="picker" :items="options" :label="crops ? '搜索并选择作物' : '搜索并选择商品'"
          :placeholder="crops ? '作物名、ID 或拼音首字母…' : '商品名或拼音首字母…'" :name-only="!crops"
          :described-by="crops ? undefined : 'market-shop-position-help'" @select="choose" />
        <IndexPicker v-if="!crops" :model-value="shelves.indexOf(shelf) + 1" :options="shelfLabels" label="发布货架筛选" @update:model-value="shelf = shelves[$event - 1] ?? ''" />
      </view>
      <view v-if="crops" class="market-rows" role="group" aria-label="已选作物和报价">
        <view v-for="row in cropRows" :key="row.cropId" class="market-crop-row">
          <view class="market-crop-name">
            <view v-if="cropsById.get(row.cropId)?.icon" class="market-quality-icon market-icon" :data-icon-tier="cropsById.get(row.cropId)?.iconTier">
              <WikiImage class="market-orb-image" mode="aspectFit" loading="lazy" :src="asset(cropsById.get(row.cropId)?.icon || '')" alt="" />
            </view>
            {{ cropsById.get(row.cropId)?.name }}
          </view>
          <MarketInput ref="prices" v-model="row.value" class="market-price-input" numeric :crop-id="row.cropId"
            :aria-label="cropsById.get(row.cropId)?.name + '的收购价'"
            :placeholder="`${bounds(row.cropId).min}–${bounds(row.cropId).max}`" :title="`收购价范围 ${bounds(row.cropId).min}–${bounds(row.cropId).max}`" />
          <WikiButton type="button" class="icon-btn" :aria-label="'移除 ' + cropsById.get(row.cropId)?.name"
            @click="removeCrop(row.cropId)">✕</WikiButton>
        </view>
      </view>
      <template v-else>
        <view id="market-shop-position-help" class="market-shop-position-help">如果需要进店购买，点击商品旁的「内」，标记为商店内部。</view>
        <view class="wiki-row">
          <text class="wiki-grow wiki-muted">已选 {{ selected.length }} / {{ LIMITS.shopItemsMax }}</text>
          <WikiButton v-if="selected.length" class="wiki-button" :disabled="busy" @click="selected = []">清空选择</WikiButton>
        </view>
        <view class="market-chips" role="group" aria-label="已选商品">
          <view v-for="row in selected" :key="row.itemId" class="market-chip">
            <view v-if="productsById.get(row.itemId)?.icon" class="market-quality-icon market-icon" :data-icon-tier="itemQuality(productsById.get(row.itemId)?.qualityRank)?.tier">
              <WikiImage class="market-orb-image" mode="aspectFit" loading="lazy" :src="asset(productsById.get(row.itemId)?.icon || '')" alt="" />
            </view>
            <view class="market-chip-name">{{ productsById.get(row.itemId)?.name }}</view>
            <view v-if="productsById.get(row.itemId)?.price != null" class="market-chip-ref market-price-frag">
              <WikiImage class="market-price-icon" mode="aspectFit" :src="asset('standalone/58952.png')" alt="" />{{ productsById.get(row.itemId)?.price?.toLocaleString('zh-CN') }} 碎钱
            </view>
            <WikiButton type="button" class="icon-btn market-chip-inside" :aria-label="productsById.get(row.itemId)?.name + '：商店内部'"
              :class="{ active: row.inside }" :aria-pressed="row.inside" @click="row.inside = !row.inside">内</WikiButton>
            <WikiButton type="button" class="icon-btn" :aria-label="'移除 ' + productsById.get(row.itemId)?.name"
              @click="removeProduct(row.itemId)">✕</WikiButton>
          </view>
        </view>
      </template>
    </view>
    <view class="market-actions">
      <WikiButton class="btn-storybook btn-storybook-yellow" type="button" :disabled="busy || (crops && !cropRows.length && !options.length)" @click="submit">{{ busy ? '发布中…' : label }}</WikiButton>
      <view class="market-status" :class="{ 'market-publish-error': error }" aria-live="polite">{{ error || (mine ? '你已报过本时段的菜价，可以继续补报别的作物，或修改自己的报价后点「更新」。' : '') }}</view>
    </view>
  </MarketDialog>
  <MarketDialog v-if="replacement" panel="crop-replace" title="确认替换报价" hint="以下作物已有不同的菜价，确认后将替换原报价。" @close="replacement = undefined">
      <view data-panel-content="crop-replace">
        <view v-if="replacement.conflicts.length" class="market-conflict-list">
          <view v-for="row in replacement.conflicts" :key="row.cropId" class="journal-row">
            <text>{{ cropsById.get(row.cropId)?.name ?? row.cropId }}</text>
            <view>{{ row.previousPrice.toLocaleString('zh-CN') }} → {{ row.price.toLocaleString('zh-CN') }} 碎钱</view>
          </view>
        </view>
        <view v-else class="market-conflict-message">{{ replacement.message }}</view>
        <view class="journal-controls backup-compare-actions">
          <WikiButton class="btn btn-secondary btn-sm" type="button" autofocus @click="replacement = undefined">取消</WikiButton>
          <WikiButton class="btn btn-primary btn-sm" type="button" @click="confirmReplacement">确认替换</WikiButton>
        </view>
      </view>
  </MarketDialog>
</template>

<style scoped>
.market-publish-picker.with-shelf { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; }
/* #ifdef H5 */
.market-publish-picker select { width: auto; max-width: 10em; appearance: auto; padding-inline: 10px; }
/* #endif */
.market-shop-position-help { margin: 5px 0 0; font-size: 12px; color: var(--ink-muted); }
.market-publish-error { color: var(--coral-ink); }
.market-conflict-list { margin: 0; padding: 0; list-style: none; }
.market-conflict-message { white-space: pre-line; }
/* #ifdef H5 */
@media (max-width: 420px) { .market-publish-picker select { max-width: 7.5em; } }
/* #endif */
</style>
