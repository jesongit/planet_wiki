<script setup lang="ts">
import { about } from "../../../../../src/lib/about";
import { TOOLBOX } from "../../../../../src/lib/site";
import CommunityLink from "../../components/CommunityLink.vue";
import WikiImage from "../../components/WikiImage.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";

let toolboxAction = "下载与使用说明";
// #ifdef MP-WEIXIN
import { onShareAppMessage, onShareTimeline } from "@dcloudio/uni-app";
import { shareCard, shareTimeline } from "../../shared/weixin-share";

toolboxAction = "复制工具箱网址";
const shareOptions = { path: "/pages/about/index", title: "关于本站" };
onShareAppMessage(() => shareCard(shareOptions));
onShareTimeline(() => shareTimeline(shareOptions));
// #endif
</script>

<template>
  <WikiShell active="/about/">
    <article class="detail-sheet about-page">
      <header class="about-heading">
        <WikiImage class="about-mascot" :src="asset('official/mascot-smile.png')" alt="" mode="aspectFit" />
        <h1 class="about-title">{{ about.title }}</h1>
      </header>
      <p>{{ about.intro }}</p>
      <section class="about-section">
        <h2>数据来源</h2>
        <p>{{ about.sources }}</p>
      </section>
      <view class="about-links">
        <section class="about-section about-toolbox">
          <h2>{{ TOOLBOX.name }}</h2>
          <p>{{ about.toolbox }}</p>
          <WikiLink class="btn-storybook btn-storybook-yellow" :href="TOOLBOX.href" target="_blank"
            rel="noopener noreferrer" :mini-copy-label="toolboxAction">{{ toolboxAction }}</WikiLink>
        </section>
        <section class="about-section">
          <h2>反馈与交流</h2>
          <p>{{ about.feedback }}</p>
          <CommunityLink class="btn-storybook" show-number />
        </section>
      </view>
    </article>
  </WikiShell>
</template>
