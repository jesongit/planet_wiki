export async function copyShareText(text: string, notify: (message: string) => void) {
  if (!text.trim()) {
    notify("暂无可分享的内容");
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // 单行 prompt 会丢失换行。使用只读文本框，支持在个人市场或材料弹窗上方手动复制。
    const dialog = document.createElement("dialog");
    dialog.dataset.panel = "share-text";
    dialog.setAttribute("aria-label", "手动复制分享文案");
    dialog.innerHTML = `
      <div class="journal-panel">
        <header class="journal-panel-header">
          <h2>请手动复制分享文案</h2>
          <button type="button" class="icon-btn" aria-label="关闭">✕</button>
        </header>
        <textarea class="backup-textarea" rows="12" aria-label="分享文案" readonly></textarea>
      </div>`;
    const field = dialog.querySelector("textarea")!;
    field.value = text;
    dialog.querySelector("button")!.onclick = () => dialog.close();
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
    field.focus();
    field.select();
    return;
  }
  notify("已复制分享文案，快去粘贴吧");
}
