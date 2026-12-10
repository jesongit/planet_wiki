<script setup lang="ts">
import { computed } from "vue";
import { isCollected, toggleCollected, type CollectionAlias } from "../shared/journal";
import WikiIcon from "./WikiIcon.vue";

const props = defineProps<{ kind: string; id: string | number; label?: string; checkedLabel?: string; alias?: CollectionAlias }>();
const checked = computed(() => isCollected(props.kind, props.id) || Boolean(props.alias && isCollected(props.alias.kind, props.alias.id)));
const title = computed(() => checked.value ? props.checkedLabel || "已收藏" : props.label || "收藏");
</script>

<template>
  <button type="button" class="check-btn is-collect" :class="label ? ['wiki-button', { 'wiki-button-active': checked }] : ['entry-icon-btn', { 'is-active': checked }]"
    :aria-pressed="checked" :aria-label="title" :title="title" @click.stop="toggleCollected(kind, id, undefined, alias)">
    <text v-if="label">{{ title }}</text><WikiIcon v-else name="check" />
  </button>
</template>
