<script setup lang="ts">
import CatalogCard from './CatalogCard.vue';
import CollectButton from './CollectButton.vue';
import { tagTone } from '../../../../src/lib/tag-tones';
import { flowerName, type Flower } from '../shared/gardening';
import { flowerSources } from '../shared/flower-sources';

defineOptions({ options: { virtualHost: true } });
defineProps<{ flower: Flower; anchor?: string }>();
</script>

<template>
  <CatalogCard :id="anchor" :name="flowerName(flower)" :icon="flower.materialIcon || flower.icon" :tier="flower.quality?.code ?? flower.quality?.tier">
    <template #sub>
      <span v-if="flower.source" class="tag tag-xs" :class="tagTone('source')">来源 {{ flowerSources(flower).join('；') }}</span>
    </template>
    <template #actions>
      <slot />
      <CollectButton kind="flowers" :id="flower.plantId" :alias="{ kind: 'codex', id: flower.materialId }" />
    </template>
  </CatalogCard>
</template>
