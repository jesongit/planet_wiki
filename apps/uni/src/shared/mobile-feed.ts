import { getCurrentInstance, nextTick, onActivated, onDeactivated, onScopeDispose, ref, type Ref } from "vue";
import { onReachBottom } from "@dcloudio/uni-app";

export function useMobileFeed(onMore: () => void): Ref<boolean> {
  const mobile = ref(false);
  // #ifdef MP-WEIXIN
  mobile.value = true;
  // 子组件也要挂到页面根实例。一次视图更新内只接受一次触底。
  let busy = false;
  let disposed = false;
  onScopeDispose(() => { disposed = true; });
  onReachBottom(() => {
    if (busy || disposed) return;
    busy = true;
    onMore();
    void nextTick(() => { busy = false; });
  }, getCurrentInstance()?.root);
  // #endif
  // #ifdef H5
  if (typeof window !== "undefined") {
    const width = window.matchMedia("(max-width: 760px)");
    let active = true;
    let frame = 0;
    let lastHeight = 0;
    function check() {
      frame = 0;
      if (!active || !mobile.value) return;
      const root = document.scrollingElement ?? document.documentElement;
      const height = root.scrollHeight;
      if (height - root.scrollTop - window.innerHeight > 240) {
        lastHeight = 0;
      } else if (height !== lastHeight) {
        lastHeight = height;
        onMore();
      }
    }
    function schedule() {
      if (active && mobile.value && !frame) frame = window.requestAnimationFrame(check);
    }
    function resize() {
      if (mobile.value !== width.matches) lastHeight = 0;
      mobile.value = width.matches;
      schedule();
    }
    // 异步列表及横竖屏切换后不足一屏时也能继续加载。
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(schedule);
    observer?.observe(document.body);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", resize);
    resize();
    // H5 的 KeepAlive 会通知页面内的子组件，避免隐藏列表响应新页面的滚动。
    onDeactivated(() => { active = false; });
    onActivated(() => { active = true; schedule(); });
    onScopeDispose(() => {
      active = false;
      observer?.disconnect();
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", resize);
    });
  }
  // #endif
  return mobile;
}
