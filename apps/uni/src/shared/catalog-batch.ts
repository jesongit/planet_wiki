import { computed, getCurrentInstance, nextTick, onScopeDispose, ref, unref, watch, type Ref, type WatchSource } from "vue";
import { onHide, onShow, onUnload } from "@dcloudio/uni-app";
import { recordPerf } from "./performance";
import { useMobileFeed } from "./mobile-feed";

const batchSize = 12;

// 手机从分享链接对应的页首开始，向后连续追加。定位远处条目时只补齐目标所在批次。
export function useCatalogFeed<T>(kind: string, source: Ref<T[]>, page: Ref<number | "all">,
  size: number | Ref<number>, reset: WatchSource[]) {
  const limit = ref(batchSize);
  const focusOffset = ref(0);
  const mobile = useMobileFeed(() => {
    if (start.value + limit.value < source.value.length && batch.rendered.value.length >= limit.value) {
      limit.value += batchSize;
    }
  });
  const start = computed(() => {
    const count = unref(size);
    const last = Math.ceil(source.value.length / count) || 1;
    const number = page.value === "all" ? 1 : Math.max(1, Math.min(last, Math.floor(page.value)));
    if (mobile.value && focusOffset.value && focusOffset.value < source.value.length) return focusOffset.value;
    return (number - 1) * count;
  });
  watch([page, ...reset], () => {
    limit.value = batchSize;
    focusOffset.value = 0;
  }, { flush: "sync" });
  function locate(index: number) {
    if (index < 0) return;
    const count = unref(size);
    if (page.value !== "all") page.value = Math.floor(index / count) + 1;
    // 全部模式和礼盒等桌面不分页的列表从目标批次开始。
    const whole = page.value === "all" || count > batchSize * 4;
    focusOffset.value = whole ? Math.floor(index / batchSize) * batchSize : 0;
    limit.value = whole ? batchSize : (Math.floor((index % count) / batchSize) + 1) * batchSize;
  }
  const batch = useCatalogBatch(kind, () => {
    if (!mobile.value && page.value === "all") return source.value;
    return source.value.slice(start.value, start.value + (mobile.value ? limit.value : unref(size)));
  }, [page, mobile, ...reset]);
  return { ...batch, mobile, locate };
}

// 先完成筛选、排序和分页。这里只限制当前列表交给视图层的行数。
export function useCatalogBatch<T>(kind: string, source: () => T[], reset: WatchSource[]) {
  const rows = computed(source);
  // #ifndef MP-WEIXIN
  return { rendered: rows, afterRender: (action: () => void) => action() };
  // #endif
  // #ifdef MP-WEIXIN
  const limit = ref(batchSize);
  const rendered = computed(() => rows.value.length <= limit.value ? rows.value : rows.value.slice(0, limit.value));
  let timer: ReturnType<typeof setTimeout> | undefined;
  let hidden = false;
  let disposed = false;
  let pending: { rows: T[]; action: () => void } | undefined;
  let started = false;
  let complete = false;

  function cancelTimer() {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }
  function pause() {
    hidden = true;
    cancelTimer();
  }
  function dispose() {
    pause();
    disposed = true;
    pending = undefined;
  }
  function advance() {
    if (hidden || disposed || timer !== undefined) return;
    const total = rows.value.length;
    if (pending && pending.rows !== rows.value) pending = undefined;
    if (total && !complete) {
      const count = Math.min(limit.value, total);
      const batches = Math.ceil(count / batchSize);
      if (!started) recordPerf("catalog:first", { kind, count, total, batches });
      started = true;
      if (count < total) {
        timer = setTimeout(() => {
          timer = undefined;
          limit.value += batchSize;
          advance();
        }, 48);
        return;
      }
      complete = true;
      recordPerf("catalog:complete", { kind, count, total, batches });
    }
    const action = pending?.action;
    pending = undefined;
    action?.(); // scrollToAnchor 内部等待 nextTick，包含最后一批节点。
  }

  // 翻页、筛选时重新分批。仅收藏、星级或材料数量变化时保留已展开的行。
  watch([() => rows.value.length, ...reset], ([total, ...keys], [previous, ...oldKeys]) => {
    if (!previous || !total || keys.some((key, index) => key !== oldKeys[index])) {
      cancelTimer();
      limit.value = batchSize;
      started = false;
      complete = false;
    } else if (rows.value.length > limit.value) complete = false;
    advance();
  }, { immediate: true });

  // CatalogPage 等是页面内的子组件，切页事件由页面根实例接收。
  const page = getCurrentInstance()?.root;
  onHide(pause, page);
  onShow(() => { hidden = false; advance(); }, page);
  onUnload(dispose, page);
  onScopeDispose(dispose);
  function afterRender(action: () => void) {
    if (disposed) return;
    pending = { rows: rows.value, action };
    // 同一轮可能还会触发分页重置，等 watcher 处理完再判断是否已经补齐。
    void nextTick(() => { if (pending) advance(); });
  }
  return { rendered, afterRender };
  // #endif
}
