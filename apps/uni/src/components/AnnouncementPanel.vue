<script setup lang="ts">
import { announcement } from '../../../../src/lib/announcement';
import { asset } from '../shared/assets';
import WikiIcon from './WikiIcon.vue';
import WikiImage from './WikiImage.vue';
import WikiButton from './WikiButton.vue';
import WikiDialog from './WikiDialog.vue';
import CommunityLink from './CommunityLink.vue';

defineProps<{ version: string; obscured?: boolean }>();
const open = defineModel<boolean>({ required: true });
const toTop = () => uni.pageScrollTo({ scrollTop: 0, duration: 250 });
</script>

<template>
  <WikiDialog v-if="open" id="announceDialog" panel-class="announce-dialog" panel="announcement" title="谷地公告" @close="open = false">
    <div class="journal-panel announce-panel">
      <header class="journal-panel-header">
        <div class="journal-panel-title-wrap">
          <div class="journal-panel-title-row">
            <WikiImage class="official-star-bullet" :src="asset('official/star-brown.png')" alt="" />
            <h2 id="announceTitle">谷地公告</h2>
          </div>
          <p class="journal-panel-hint">{{ announcement.date }}更新 · 数据版本 {{ version }}</p>
        </div>
        <WikiButton class="icon-btn" aria-label="关闭公告" @click="open = false">✕</WikiButton>
      </header>
      <div class="announce-body">
        <ul class="announce-list">
          <li class="announce-entry" v-for="[title, text] in announcement.entries" :key="title"><strong class="announce-label">{{ title }}</strong><span>{{ text }}</span></li>
        </ul>
        <section class="announce-feedback" aria-labelledby="announceFeedbackTitle">
          <h3 class="announce-label" id="announceFeedbackTitle">问题反馈与共建</h3>
          <p>遇到任何问题，或有建议想一起完善谷地手账，欢迎进群交流。群里的机器人还有更多方便快捷的功能。</p>
        </section>
        <CommunityLink class="announce-qq-btn" show-number />
      </div>
    </div>
  </WikiDialog>
  <div class="float-actions page-tools" :class="{ 'tools-obscured': open || obscured }" aria-label="页面工具">
    <WikiButton class="icon-btn float-btn float-announce" data-float-announce title="查看公告" aria-label="查看公告" aria-haspopup="dialog" aria-controls="announceDialog" @click="open = true"><WikiIcon name="bell" /></WikiButton>
    <WikiButton class="icon-btn float-btn float-top" title="回到顶部" aria-label="回到顶部" @click="toTop"><WikiIcon name="up" /><text class="float-top-label">回到顶部</text></WikiButton>
  </div>
</template>
