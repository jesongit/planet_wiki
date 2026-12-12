<script lang="ts">
import { asset } from "../shared/assets";

let lightbox: HTMLDialogElement | undefined;

function showPhoto(src: string, alt: string) {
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
}
</script>

<script setup lang="ts">
import { NativeButton } from "./NativeControls";
defineProps<{ path: string; alt: string; imageClass?: string }>();
</script>

<template>
  <NativeButton type="button" class="lightbox-trigger" title="点击放大查看" :data-lightbox-src="asset(path)" :data-lightbox-alt="alt"
    @click="showPhoto(asset(path), alt)">
    <img :class="imageClass" :src="asset(path)" :alt="alt" loading="lazy" decoding="async" />
  </NativeButton>
</template>
