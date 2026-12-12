import { nextTick, type ComponentPublicInstance } from "vue";

export async function scrollToAnchor(id: string, owner?: ComponentPublicInstance) {
  if (!id) return;
  // #ifndef H5
  const page = getCurrentPages().at(-1);
  // #endif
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
    // 查询期间可能已跳转，避免在新页面或刚返回的列表上执行旧锚点滚动。
    if (page && page === getCurrentPages().at(-1) && target && viewport) uni.pageScrollTo({ scrollTop: target.top + viewport.scrollTop, duration: 0 });
  });
  // #endif
}
