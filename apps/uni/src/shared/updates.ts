// 刷新和异常回首页都要等编辑、提交结束，且页面在前台。
let holds = 0;
let visible = true;
let pending: { priority: number; run: () => void } | undefined;

function flush() {
  if (!visible || holds || !pending) return;
  const action = pending;
  pending = undefined;
  action.run();
}

export function setUpdateVisible(value: boolean) {
  visible = value;
  if (value) flush();
}

export function holdUpdates() {
  holds++;
  return () => {
    holds--;
    // 等提交结果写回本机，并允许两个连续弹窗交接。
    if (pending && !holds) setTimeout(flush, 0);
  };
}

export function whenSafe(run: () => void, priority = 0) {
  if (!pending || pending.priority <= priority) pending = { run, priority };
  flush();
}

export function returnHome() {
  whenSafe(() => {
    // #ifdef H5
    if (location.pathname !== "/" && location.pathname !== "/index.html") location.replace("/");
    // #endif
    // #ifdef MP-WEIXIN
    const pages = getCurrentPages();
    if (pages[pages.length - 1]?.route !== "pages/index/index") {
      uni.reLaunch({ url: "/pages/index/index" }).catch(() => uni.showToast({ title: "请重新打开小程序", icon: "none" }));
    }
    // #endif
  }, 1);
}
