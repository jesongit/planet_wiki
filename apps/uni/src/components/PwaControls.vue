<script setup lang="ts">
import { ref } from 'vue';
import { applyUpdate, install, postponed, promptEvent, showInstall, updateReady } from '../shared/pwa';
import WikiDialog from './WikiDialog.vue';

defineEmits<{ backup: [] }>();
const guide = ref(false);
const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const android = /Android/i.test(navigator.userAgent);
</script>

<template>
  <button v-if="showInstall" class="wiki-button" type="button" @click="guide = true">安装到桌面</button>
  <button v-if="updateReady && postponed" class="wiki-button" type="button" @click="postponed = false">查看更新</button>
  <WikiDialog v-if="guide && showInstall" title="安装星布谷星笺" panel="install" panel-class="pwa-guide" @close="guide = false">
    <div class="wiki-stack">
      <strong class="wiki-heading">安装星布谷星笺</strong>
      <p>桌面应用可能无法读取浏览器里的记录，尤其是 iPhone 和 iPad。要迁移图鉴进度，可先在「手账备份」核对 UID 并上传，安装后用同一 UID 同步。制作清单只保留在本机。知道 UID 的人可以读取和更新备份。</p>
      <p v-if="ios">用 Safari 打开本站，点「分享」→「添加到主屏幕」，如有「作为网页 App 打开」请开启，再点「添加」。</p>
      <p v-else-if="android">用 Chrome 打开本站，在浏览器菜单中选择「安装应用」或「添加到主屏幕」。</p>
      <p v-else>在 Chrome 或 Edge 地址栏点安装图标，也可在浏览器菜单中选择安装此网站。Mac 上可用 Safari 的「添加到程序坞」。</p>
      <small>离线时可查看已缓存的图鉴，市场需要联网。</small>
      <div class="wiki-row">
        <button class="wiki-button" type="button" @click="guide = false; $emit('backup')">手账备份</button>
        <button v-if="promptEvent" class="wiki-button wiki-button-active" type="button" @click="install">立即安装</button>
        <button class="wiki-button" type="button" @click="guide = false">关闭</button>
      </div>
    </div>
  </WikiDialog>
  <aside v-if="updateReady && !postponed" class="pwa-update wiki-panel wiki-row" role="status">
    <span>有新版本，请先保存当前编辑。</span>
    <button class="wiki-button" type="button" @click="postponed = true">稍后</button>
    <button class="wiki-button wiki-button-active" type="button" @click="applyUpdate">更新并刷新</button>
  </aside>
</template>

<style>
.wiki-shell .pwa-guide { max-width: min(420px, 90vw); color: var(--ink); background: var(--paper-card); border: 1px solid var(--line-soft); border-radius: 18px; padding: 20px; line-height: 1.6; text-align: left; }
.pwa-update { position: fixed; z-index: 1000; right: 14px; bottom: calc(14px + env(safe-area-inset-bottom)); max-width: calc(100vw - 28px); color: var(--ink); font-size: 14px; }
</style>
