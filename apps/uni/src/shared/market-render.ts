import { computed, ref, watch, type ComputedRef, type WatchSource } from 'vue';

// 只限制交给视图的数量，搜索、统计、分享和服务端分页始终使用完整结果。
export function useMarketBatch<T>(rows: ComputedRef<T[]>, reset: WatchSource[], size = 3) {
  // #ifndef MP-WEIXIN
  return rows;
  // #endif
  // #ifdef MP-WEIXIN
  const limit = ref(size);
  watch([() => rows.value.length, ...reset], ([total, ...keys], [previous, ...oldKeys], cleanup) => {
    if (!previous || !total || keys.some((key, i) => key !== oldKeys[i])) limit.value = size;
    if (limit.value >= rows.value.length) return;
    const timer = setInterval(() => {
      limit.value += size;
      if (limit.value >= rows.value.length) clearInterval(timer);
    }, 64);
    cleanup(() => clearInterval(timer));
  }, { immediate: true });
  return computed(() => rows.value.slice(0, limit.value));
  // #endif
}

// 快照只用于抢先展示。GET 仍由公共缓存决定是否需要联网，目录较慢时要补上等待时间。
export async function loadMarketFirst<D, T extends { now: string; resetAt: string }>(
  directory: D | Promise<D>, request: Promise<T>, apply: (directory: D, list: T) => void, peek?: () => T | undefined,
) {
  let received: number | undefined;
  const [data, list] = await Promise.all([
    Promise.resolve(directory).then(data => {
      if (received === undefined) {
        const preview = peek?.();
        if (preview && Date.parse(preview.resetAt) > Date.parse(preview.now)) apply(data, preview);
      }
      return data;
    }),
    request.finally(() => { received = Date.now(); }),
  ]);
  const now = new Date(Date.parse(list.now) + (Date.now() - received!)).toISOString();
  apply(data, { ...list, now });
}
