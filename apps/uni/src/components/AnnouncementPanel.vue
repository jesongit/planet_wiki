<script setup lang="ts">
import { ref } from "vue";
import { announcement } from "../../../../src/lib/announcement";
import { asset } from "../shared/assets";
import { NativeButton } from "./NativeControls";
import WikiIcon from "./WikiIcon.vue";

defineProps<{ version: string }>();
const dialog = ref<HTMLDialogElement>();
const toTop = () => window.scrollTo({ top: 0, behavior: "smooth" });
</script>

<template>
  <dialog id="announceDialog" ref="dialog" class="announce-dialog" aria-labelledby="announceTitle" @click.self="dialog?.close()">
    <div class="journal-panel announce-panel">
      <header class="journal-panel-header">
        <div class="journal-panel-title-wrap">
          <div class="journal-panel-title-row">
            <img class="official-star-bullet" :src="asset('official/star-brown.png')" alt="" />
            <h2 id="announceTitle">谷地公告</h2>
          </div>
          <p class="journal-panel-hint">{{ announcement.date }}更新 · 数据版本 {{ version }}</p>
        </div>
        <NativeButton class="icon-btn" type="button" aria-label="关闭公告" @click="dialog?.close()">✕</NativeButton>
      </header>
      <div class="announce-body">
        <ul class="announce-list">
          <li v-for="[title, text] in announcement.entries" :key="title"><strong>{{ title }}</strong><span>{{ text }}</span></li>
        </ul>
        <section class="announce-feedback" aria-labelledby="announceFeedbackTitle">
          <h3 id="announceFeedbackTitle">问题反馈与共建</h3>
          <p>遇到任何问题，或有建议想一起完善谷地手账，欢迎进群交流。群里的机器人还有更多方便快捷的功能。</p>
        </section>
        <a class="announce-qq-btn" href="https://qm.qq.com/q/daa2LltuqQ" target="_blank" rel="noopener noreferrer">
          <WikiIcon name="qq" /> 一键加入 Q 群：164102240
        </a>
      </div>
    </div>
  </dialog>
  <div class="float-actions" aria-label="页面工具">
    <NativeButton class="icon-btn float-btn" type="button" data-float-announce title="查看公告" aria-label="查看公告"
      aria-haspopup="dialog" aria-controls="announceDialog" @click="dialog?.showModal()">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M6 10a6 6 0 0 1 12 0c0 3.2.6 4.6 1.4 5.6.4.5.1 1.4-.7 1.4H5.3c-.8 0-1.1-.9-.7-1.4C5.4 14.6 6 13.2 6 10Z" />
        <path d="M10 20a2.2 2.2 0 0 0 4 0" />
      </svg>
    </NativeButton>
    <NativeButton class="icon-btn float-btn" type="button" title="回到顶部" aria-label="回到顶部" @click="toTop">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 19V5m-6 6 6-6 6 6" />
      </svg>
    </NativeButton>
  </div>
</template>
