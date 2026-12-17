<script lang="ts">
import { asset } from "../shared/assets";

// #ifdef H5
let lightbox: HTMLDialogElement | undefined;

// #endif
function showPhoto(src: string, alt: string) {
  // #ifdef H5
  if (!lightbox) {
    const dialog = document.createElement("dialog");
    dialog.className = "lightbox-dialog";
    dialog.dataset.lightbox = "";
    dialog.setAttribute("aria-label", "图片预览");
    dialog.innerHTML = `<div class="lightbox-stage" data-lightbox-backdrop>
      <button class="lightbox-close icon-btn" type="button" aria-label="关闭图片预览" autofocus>✕</button>
      <img class="lightbox-img" data-lightbox-img alt="" />
      <p class="lightbox-caption" data-lightbox-caption></p>
    </div>`;
    dialog.addEventListener("click", event => {
      if (event.target === dialog || (event.target as HTMLElement).matches(".lightbox-stage,.lightbox-close")) dialog.close();
    });
    dialog.addEventListener("close", () => {
      if (!dialog.open) dialog.querySelector("img")?.removeAttribute("src");
    });
    document.body.append(dialog);
    lightbox = dialog;
  }
  const img = lightbox.querySelector("img")!;
  const caption = lightbox.querySelector("p")!;
  img.src = src;
  img.alt = caption.textContent = alt;
  caption.hidden = !alt;
  if (!lightbox.open) lightbox.showModal();
  // #endif
  // #ifndef H5
  uni.previewImage({ urls: [src], current: src });
  // #endif
}
</script>

<script setup lang="ts">
import { computed, ref, inject } from "vue";
import WikiButton from "./WikiButton.vue";
import WikiImage from "./WikiImage.vue";
defineOptions({ options: { virtualHost: true } });
const props = defineProps<{ path: string; alt: string; imageClass?: string }>();
const inDialog = inject('insideWikiDialog', false);
const src = computed(() => asset(props.path));
const failedSrc = ref("");

function openPhoto() {
  if (failedSrc.value === src.value) {
    failedSrc.value = "";
    return;
  }
  showPhoto(src.value, props.alt);
}
</script>

<template>
  <WikiImage v-if="inDialog" :class="imageClass || 'zoom-media'" :src="src" :alt="alt" mode="aspectFit" />
  <WikiButton v-else type="button" class="lightbox-trigger" :title="failedSrc === src ? '点击重试' : '点击放大查看'"
    :data-lightbox-src="src" :data-lightbox-alt="alt" @click="openPhoto">
    <text v-if="failedSrc === src">图片加载失败，点击重试</text>
    <WikiImage v-else :class="imageClass || 'zoom-media'" :src="src" :alt="alt" mode="aspectFit"
      :loading="imageClass === 'wiki-plate' ? 'eager' : 'lazy'" @error="failedSrc = src" />
  </WikiButton>
</template>
