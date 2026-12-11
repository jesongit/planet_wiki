import "../styles/share-image.css";
import { toast } from "./journal";
import { SHARE_FOOTER, renderShareImage, type ShareImage } from "./share-image-renderer";

function createPreview() {
  const dialog = document.createElement("dialog");
  dialog.className = "share-image-dialog";
  dialog.dataset.panel = "share-image";
  dialog.setAttribute("aria-labelledby", "share-image-title");
  dialog.innerHTML = `
    <div class="journal-panel share-image-panel">
      <div class="journal-panel-header">
        <div class="journal-panel-title-row"><h2 id="share-image-title">分享图片</h2></div>
        <button class="icon-btn" type="button" data-close aria-label="关闭" autofocus>×</button>
      </div>
      <div class="share-image-preview" tabindex="0" aria-label="分享图预览" hidden><img alt=""></div>
      <p class="share-image-status" role="status"></p>
      <div class="share-image-actions">
        <button class="btn-storybook btn-storybook-yellow" type="button" data-share>系统分享</button>
        <button class="btn-storybook btn-storybook-yellow" type="button" data-copy-image>复制图片</button>
        <button class="btn-storybook" type="button" data-save>保存图片</button>
        <button class="btn-storybook" type="button" data-copy-text>复制文案</button>
      </div>
    </div>`;
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog || event.target === dialog.querySelector("[data-close]")) dialog.close();
  });
  document.body.append(dialog);
  return dialog;
}

let preview: HTMLDialogElement | undefined;
let imageUrl: string | undefined;
let sharing = false;

function releaseImage() {
  if (imageUrl) URL.revokeObjectURL(imageUrl);
  imageUrl = undefined;
}

async function writeImage(blob: Promise<Blob>) {
  // Pass the promise inside the item so the clipboard write starts within the click gesture.
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}

function showFallback(data: ShareImage, notify: (message: string) => void, message: string, file?: File, canCopy = false, canShare = false) {
  const dialog = preview ??= createPreview();
  const isCurrent = () => dialog.open;
  const title = dialog.querySelector("h2")!;
  const view = dialog.querySelector<HTMLElement>(".share-image-preview")!;
  const image = view.querySelector("img")!;
  const status = dialog.querySelector<HTMLElement>("[role=status]")!;
  const copy = dialog.querySelector<HTMLButtonElement>("[data-copy-image]")!;
  const share = dialog.querySelector<HTMLButtonElement>("[data-share]")!;
  const save = dialog.querySelector<HTMLButtonElement>("[data-save]")!;
  const text = dialog.querySelector<HTMLButtonElement>("[data-copy-text]")!;
  releaseImage();
  image.removeAttribute("src");
  title.textContent = data.title;
  view.hidden = save.hidden = !file;
  copy.hidden = !canCopy;
  share.hidden = !canShare;
  status.textContent = message;
  text.onclick = async () => {
    const content = [data.title, ...data.lines, SHARE_FOOTER].join("\n");
    try {
      await navigator.clipboard.writeText(content);
      if (isCurrent()) status.textContent = "已复制文案";
    } catch {
      if (isCurrent()) window.prompt("请手动复制分享文案", content);
    }
  };
  dialog.onclose = () => {
    // A queued close event from a previous opening must not release a new preview.
    if (dialog.open) return;
    releaseImage();
    image.removeAttribute("src");
    save.onclick = share.onclick = copy.onclick = text.onclick = null;
  };
  if (!dialog.open) dialog.showModal();

  if (!file) return;
  imageUrl = URL.createObjectURL(file);
  image.src = imageUrl;
  image.alt = `${data.title}的完整分享图`;
  save.onclick = () => {
    const anchor = document.createElement("a");
    anchor.href = image.src;
    anchor.download = file.name;
    anchor.click();
  };
  share.onclick = async () => {
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      if (isCurrent() && !cancelledShare(error)) status.textContent = "系统分享未完成，可以保存图片后发送。";
    }
  };
  copy.onclick = async () => {
    try {
      await writeImage(Promise.resolve(file));
      if (isCurrent()) dialog.close();
      notify("已复制图片，可直接粘贴到聊天窗口。");
    } catch {
      if (isCurrent()) status.textContent = "复制图片失败，可以重试或保存图片。";
    }
  };
}

function cancelledShare(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}

export async function openShareImage(data: ShareImage, notify = toast) {
  if (sharing) return;
  sharing = true;
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const canCopy = !mobile && typeof ClipboardItem === "function" && typeof navigator.clipboard?.write === "function"
    && (typeof ClipboardItem.supports !== "function" || ClipboardItem.supports("image/png"));
  try {
    const blob = renderShareImage(data);
    const automaticCopy = canCopy ? writeImage(blob).then(() => true, () => false) : undefined;
    const png = await blob;
    if (await automaticCopy) {
      notify("已复制图片，可直接粘贴到聊天窗口。");
      return;
    }

    const file = new File([png], `${data.title.replace(/[\\/:*?"<>|]/g, "-")}.png`, { type: "image/png" });
    const payload = { files: [file] };
    const canShare = mobile && typeof navigator.share === "function" && Boolean(navigator.canShare?.(payload));
    if (canShare && navigator.userActivation?.isActive !== false) {
      try {
        await navigator.share(payload);
        return;
      } catch (error) {
        if (cancelledShare(error)) return;
      }
    }
    const message = canShare ? "请点系统分享，也可以保存图片后发送。"
      : canCopy ? "复制图片失败，可以重试或保存图片。"
      : "可以保存图片后发送。";
    showFallback(data, notify, message, file, canCopy, canShare);
  } catch {
    showFallback(data, notify, "暂时无法生成分享图，可以复制文案。");
  } finally {
    sharing = false;
  }
}
