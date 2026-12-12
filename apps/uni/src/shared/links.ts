import { nextTick, type ComponentPublicInstance } from "vue";

export async function scrollToAnchor(id: string, owner?: ComponentPublicInstance) {
  if (!id) return;
  await nextTick();
  // #ifdef H5
  document.getElementById(id)?.scrollIntoView({ block: "start" });
  // #endif
  // #ifndef H5
  if (!/^[\w-]+$/.test(id)) return;
  const query = uni.createSelectorQuery();
  if (owner) query.in(owner);
  query.select("#" + id).boundingClientRect();
  query.selectViewport().scrollOffset(() => {});
  query.exec(([target, viewport]) => {
    if (target && viewport) uni.pageScrollTo({ scrollTop: target.top + viewport.scrollTop, duration: 0 });
  });
  // #endif
}
