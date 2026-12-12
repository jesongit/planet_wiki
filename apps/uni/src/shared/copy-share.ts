// #ifdef H5
import { copyShareText } from "../../../../src/scripts/share-text";
// #endif

export async function copyShare(text: string): Promise<void> {
  const notify = (title: string) => uni.showToast({ title, icon: "none" });
  // #ifdef H5
  await copyShareText(text, notify);
  // #endif
  // #ifndef H5
  if (!text.trim()) {
    notify("暂无可分享的内容");
    return;
  }
  try {
    await uni.setClipboardData({ data: text });
  } catch {
    notify("复制失败，请重试");
  }
  // #endif
}
