<script setup lang="ts">
import { computed } from "vue";
import { catalogPageNumbers, catalogPageSize } from "../../../../src/lib/catalog-page";
import WikiLink from "./WikiLink.vue";

defineOptions({ options: { virtualHost: true } });
const props = defineProps<{
  page: number; pages: number; total?: number; top?: boolean; href?: (page: number) => string;
}>();
defineEmits<{ change: [page: number] }>();
const numbers = computed(() => catalogPageNumbers(props.page, props.pages));
</script>

<template>
  <nav v-if="pages > 1" class="catalog-pagination" :class="top ? 'is-top' : 'is-bottom'"
    :aria-label="top ? '图鉴顶部分页' : '图鉴底部分页'" data-catalog-static-pagination>
    <text class="catalog-pagination-label">
      {{ total === undefined ? '' : (page - 1) * catalogPageSize + 1 + '–' + Math.min(page * catalogPageSize, total) + ' / ' + total + ' 条 · ' }}第 {{ page }}/{{ pages }} 页
    </text>
    <view class="catalog-pagination-controls">
      <WikiLink v-if="href && page > 1" class="page-btn page-arrow" :href="href(page - 1)" aria-label="上一页">‹</WikiLink>
      <button v-else class="page-btn page-arrow" type="button" :disabled="page === 1" aria-label="上一页"
        @click="$emit('change', page - 1)">‹</button>
      <ol class="catalog-pagination-numbers">
        <template v-for="(number, index) in numbers" :key="number">
          <li v-if="index && number - numbers[index - 1] > 1" class="catalog-pagination-gap" aria-hidden="true">…</li>
          <li class="catalog-pagination-item">
            <!-- 微信 wx:if 只能接收可序列化的值，直接传 href 函数会丢失页码分支。 -->
            <WikiLink v-if="!!href" class="page-btn" :class="{ active: page === number }" :href="href(number)"
              :aria-current="page === number ? 'page' : undefined">{{ number }}</WikiLink>
            <button v-else type="button" class="page-btn" :class="{ active: page === number }"
              :aria-current="page === number ? 'page' : undefined" @click="$emit('change', number)">{{ number }}</button>
          </li>
        </template>
      </ol>
      <WikiLink v-if="href && page < pages" class="page-btn page-arrow" :href="href(page + 1)" aria-label="下一页">›</WikiLink>
      <button v-else class="page-btn page-arrow" type="button" :disabled="page === pages" aria-label="下一页"
        @click="$emit('change', page + 1)">›</button>
    </view>
  </nav>
</template>
