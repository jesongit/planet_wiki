<script setup lang="ts">
import { onLoad } from "@dcloudio/uni-app";
import { returnHome } from "../../shared/updates";
import WikiImage from "../../components/WikiImage.vue";
import WikiLink from "../../components/WikiLink.vue";
import WikiShell from "../../components/WikiShell.vue";
import { asset } from "../../shared/assets";

onLoad(returnHome);

// #ifdef MP-WEIXIN
import { onShareAppMessage } from "@dcloudio/uni-app";
import { shareCard } from "../../shared/weixin-share";

onShareAppMessage(() => shareCard({ path: "/pages/index/index", title: "星布谷星笺" }));
// #endif
</script>

<template>
  <WikiShell>
    <article class="detail-sheet notfound-card">
      <WikiImage class="notfound-mascot" alt="" :src="asset('official/mascot-smile.png')" mode="aspectFit" />
      <h1 class="wiki-title">这页手账被星风吹走啦</h1>
      <view class="notfound-links">
        <WikiLink href="/" class="btn btn-primary">返回星布谷星笺首页</WikiLink>
        <WikiLink href="/neighbors/" class="btn btn-secondary">友邻档案</WikiLink>
        <WikiLink href="/creatures/" class="btn btn-secondary">动物图鉴</WikiLink>
        <WikiLink href="/cooking/" class="btn btn-secondary">烹饪菜谱</WikiLink>
      </view>
    </article>
  </WikiShell>
</template>

<style scoped>
.notfound-card { text-align: center; }
.notfound-card .notfound-mascot { width: 100px; height: 100px; }
.notfound-links { display: flex; justify-content: center; gap: 7px; flex-wrap: wrap; margin-top: 14px; }
</style>
