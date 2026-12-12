<script setup lang="ts">
import WikiButton from './WikiButton.vue';
// #ifdef H5
import { copyMarketText } from '../../../../src/scripts/market-shared';
// #endif
// #ifndef H5
import { copyCode } from '../shared/market-profile';
// #endif

defineOptions({ options: { virtualHost: true } });
const props = defineProps<{ value: string; label: string; uid: boolean }>();
function copy() {
  const { value, label } = props;
  // #ifdef H5
  void copyMarketText(value, '已复制' + label, '请手动复制' + label);
  // #endif
  // #ifndef H5
  copyCode(value);
  // #endif
}
</script>

<template>
  <WikiButton type="button" class="tag tag-xs market-copy market-identity market-quote-button"
    :class="uid ? 'tag-gold' : 'tag-blue'" :title="'复制' + label + ' ' + value" @click="copy">{{ value }}</WikiButton>
</template>
