<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import type { CropConflict } from "../../../../functions/_lib/merge";
import { identityKey } from "../../../../functions/_lib/merge";
import type { CropPost, MarketCatalog, Publisher, ShopPost } from "../../../../functions/_lib/types";
import { LIMITS } from "../../../../functions/_lib/validate";
import { createMarketItemIcon, priceFragment } from "../../../../src/scripts/market-shared";
import { MarketApiError, publishCrops, publishShop } from "../shared/market-api";
import MarketCombobox from "./MarketCombobox.vue";
import MarketDialog from "./MarketDialog.vue";
import MarketProfileFields from "./MarketProfileFields.vue";
import { NativeButton, NativeInput } from "./NativeControls";

type ShopItem = MarketCatalog["shop"]["items"][number];
const props = defineProps<{ crops: boolean; catalog: MarketCatalog; posts: CropPost[]; shop: ShopItem[] }>();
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
const mine = computed(() => profile.value && props.posts.find(post => identityKey(post.profile) === identityKey(profile.value!)));
const label = computed(() => props.crops ? mine.value ? "更新我的菜价" : "发布菜价" : "发布商品");
const cropsById = new Map(props.catalog.crops.crops.map(crop => [crop.cropId, crop]));
const productsById = new Map(props.shop.map(item => [item.itemId, item]));
const options = computed(() => props.crops ? props.catalog.crops.crops
  .filter(crop => !cropRows.value.some(row => row.cropId === crop.cropId))
  .map(crop => ({ value: crop.cropId, label: crop.name, icon: crop.icon, iconTier: crop.iconTier }))
  : props.shop.filter(item => (!shelf.value || item.tabs.includes(shelf.value)) && !selected.value.some(row => row.itemId === item.itemId))
    .map(item => ({ value: item.itemId, label: item.name, icon: item.icon, qualityRank: item.qualityRank })));

const conflictDialog = ref<HTMLDialogElement>();
const replacement = ref<{ body: Parameters<typeof publishCrops>[0]; conflicts: CropConflict[]; message: string }>();
const prices = new Map<number, HTMLInputElement>();

function loadProfile(value: Publisher) {
  const opening = profile.value === undefined;
  profile.value = value;
  if (opening && props.crops) cropRows.value = (mine.value?.entries ?? []).filter(row => cropsById.has(row.cropId))
    .map(({ cropId, price }) => ({ cropId, value: String(price) }));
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
  if (cropRows.value.length >= LIMITS.cropEntriesMax) {
    error.value = `单次最多提交 ${LIMITS.cropEntriesMax} 条报价`;
    return;
  }
  cropRows.value.push({ cropId: id, value: "" });
  await nextTick();
  prices.get(id)?.focus();
}

function readPrice(row: typeof cropRows.value[number], event: Event) {
  const input = event.target as HTMLInputElement;
  row.value = input.value = input.value.replace(/\D/g, "");
}

function appendItem(root: unknown, id: number) {
  if (!(root instanceof HTMLElement)) return;
  const crop = cropsById.get(id);
  const item = productsById.get(id);
  const icon = createMarketItemIcon(crop?.icon ?? item?.icon, crop?.iconTier ?? item?.qualityRank, "market-icon");
  root.replaceChildren(...(icon ? [icon] : []));
}

function appendPrice(root: unknown, price: number | null | undefined) {
  if (!(root instanceof HTMLElement)) return;
  const content = priceFragment(price);
  root.replaceChildren(...(content ? [content] : []));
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

function submit() {
  if (busy.value) return;
  error.value = "";
  const owner = profileForm.value?.validate();
  if (!owner) return;
  if (!props.crops) {
    if (!selected.value.length) {
      error.value = "请至少添加一件商品";
      picker.value?.focus();
      return;
    }
    void request(async () => (await publishShop({ profile: owner, items: selected.value })).post, owner);
    return;
  }
  if (!cropRows.value.length) {
    error.value = "先选择作物并填写菜价";
    picker.value?.focus();
    return;
  }
  const invalid = cropRows.value.find(({ cropId, value }) => {
    const { min, max } = bounds(cropId);
    return !value || Number(value) < min || Number(value) > max;
  });
  if (invalid) {
    const { min, max } = bounds(invalid.cropId);
    error.value = `「${cropsById.get(invalid.cropId)!.name}」的价格请填 ${min}–${max} 的整数`;
    prices.get(invalid.cropId)?.focus();
    return;
  }
  const body = { profile: owner, entries: cropRows.value.map(({ cropId, value }) => ({ cropId, price: Number(value) })) };
  void request(async () => {
    try {
      return (await publishCrops(body)).post;
    } catch (cause) {
      if (!(cause instanceof MarketApiError) || cause.status !== 409 || cause.code !== "REPLACE_CONFIRM") throw cause;
      replacement.value = { body, conflicts: cause.conflicts ?? [], message: cause.message };
      await nextTick();
      conflictDialog.value?.showModal();
      return undefined;
    }
  }, owner);
}

function confirmReplacement() {
  const body = replacement.value?.body;
  if (!body) return;
  conflictDialog.value?.close();
  void request(async () => (await publishCrops({ ...body, confirmReplace: true })).post, body.profile);
}
</script>

<template>
  <MarketDialog :panel="crops ? 'market-publish-crops' : 'market-publish-shop'"
    :title="crops ? '发布我的菜价' : '发布商品'" :busy="busy"
    :hint="crops ? '填一次身份，市场发布时可重复使用' : '把今天你家格连商店上架的商品晒出来，别人按 UID 找你买'" @close="emit('close')">
    <MarketProfileFields ref="profileForm" @change="loadProfile" />
    <div class="market-editor">
      <div class="market-publish-picker" :class="{ 'with-shelf': !crops }">
        <MarketCombobox ref="picker" :items="options" :label="crops ? '搜索并选择作物' : '搜索并选择商品'"
          :placeholder="crops ? '作物名、ID 或拼音首字母…' : '商品名或拼音首字母…'" :name-only="!crops"
          :described-by="crops ? undefined : 'market-shop-position-help'" @select="choose" />
        <select v-if="!crops" v-model="shelf" class="market-input" aria-label="发布货架筛选">
          <option value="">全部货架</option>
          <option v-for="name in shelves" :key="name">{{ name }}</option>
        </select>
      </div>
      <div v-if="crops" class="market-rows" role="group" aria-label="已选作物和报价">
        <div v-for="row in cropRows" :key="row.cropId" class="market-crop-row">
          <span class="market-crop-name"><span class="market-publish-icon" :ref="el => appendItem(el, row.cropId)" />{{ cropsById.get(row.cropId)?.name }}</span>
          <NativeInput class="market-input market-price-input" type="text" inputmode="numeric" pattern="\d*" autocomplete="off"
            :aria-label="cropsById.get(row.cropId)?.name + '的收购价'" :value="row.value"
            :placeholder="`${bounds(row.cropId).min}–${bounds(row.cropId).max}`" :title="`收购价范围 ${bounds(row.cropId).min}–${bounds(row.cropId).max}`"
            :ref="el => el ? prices.set(row.cropId, (el as InstanceType<typeof NativeInput>).$el) : prices.delete(row.cropId)" @input="readPrice(row, $event)" />
          <NativeButton type="button" class="icon-btn" :aria-label="'移除 ' + cropsById.get(row.cropId)?.name"
            @click="cropRows = cropRows.filter(item => item !== row)">✕</NativeButton>
        </div>
      </div>
      <template v-else>
        <p id="market-shop-position-help" class="market-shop-position-help">如果需要进店购买，点击商品旁的「内」，标记为商店内部。</p>
        <div class="market-chips" role="group" aria-label="已选商品">
          <div v-for="row in selected" :key="row.itemId" class="market-chip">
            <span class="market-publish-icon" :ref="el => appendItem(el, row.itemId)" />
            <span class="market-chip-name">{{ productsById.get(row.itemId)?.name }}</span>
            <span v-if="productsById.get(row.itemId)?.price != null" class="market-chip-ref" :ref="el => appendPrice(el, productsById.get(row.itemId)?.price)" />
            <NativeButton type="button" class="icon-btn market-chip-inside" :aria-label="productsById.get(row.itemId)?.name + '：商店内部'"
              :aria-pressed="row.inside" @click="row.inside = !row.inside">内</NativeButton>
            <NativeButton type="button" class="icon-btn" :aria-label="'移除 ' + productsById.get(row.itemId)?.name"
              @click="selected = selected.filter(item => item !== row)">✕</NativeButton>
          </div>
        </div>
      </template>
    </div>
    <div class="market-actions">
      <NativeButton class="btn-storybook btn-storybook-yellow" type="button" :disabled="busy" @click="submit">{{ busy ? '发布中…' : label }}</NativeButton>
      <p class="market-status" :class="{ 'market-publish-error': error }" aria-live="polite">{{ error || (mine ? '你已报过本时段的菜价，可以继续补报别的作物，或修改自己的报价后点「更新」。' : '') }}</p>
    </div>
  </MarketDialog>
  <dialog v-if="replacement" ref="conflictDialog" data-panel="crop-replace" aria-labelledby="crop-replace-title" @close="replacement = undefined">
    <div class="journal-panel">
      <header class="journal-panel-header">
        <div>
          <div class="journal-panel-title-row"><h2 id="crop-replace-title">确认替换报价</h2></div>
          <p class="journal-panel-hint">以下作物已有不同的菜价，确认后将替换原报价。</p>
        </div>
        <NativeButton class="icon-btn" type="button" aria-label="关闭" @click="conflictDialog?.close()">✕</NativeButton>
      </header>
      <div data-panel-content="crop-replace">
        <ul v-if="replacement.conflicts.length" class="market-conflict-list">
          <li v-for="row in replacement.conflicts" :key="row.cropId" class="journal-row">
            <strong>{{ cropsById.get(row.cropId)?.name ?? row.cropId }}</strong>
            <span>{{ row.previousPrice.toLocaleString('zh-CN') }} → {{ row.price.toLocaleString('zh-CN') }} 碎钱</span>
          </li>
        </ul>
        <p v-else class="market-conflict-message">{{ replacement.message }}</p>
        <div class="journal-controls backup-compare-actions">
          <NativeButton class="btn btn-secondary btn-sm" type="button" autofocus @click="conflictDialog?.close()">取消</NativeButton>
          <NativeButton class="btn btn-primary btn-sm" type="button" @click="confirmReplacement">确认替换</NativeButton>
        </div>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.market-publish-picker.with-shelf { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; }
.market-publish-picker select { width: auto; max-width: 10em; appearance: auto; padding-inline: 10px; }
.market-shop-position-help { margin: 5px 0 0; font-size: 12px; color: var(--ink-muted); }
.market-publish-icon { display: contents; }
.market-publish-error { color: var(--coral-ink); }
.market-conflict-list { margin: 0; padding: 0; list-style: none; }
.market-conflict-message { white-space: pre-line; }
@media (max-width: 420px) { .market-publish-picker select { max-width: 7.5em; } }
</style>
