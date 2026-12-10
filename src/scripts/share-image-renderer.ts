import { SITE_HOME, SITE_NAME } from "../lib/site";

export type ShareImage = {
  title: string;
  content: HTMLElement;
  lines: string[];
  width?: number;
};

export const SHARE_FOOTER = `查攻略、图鉴和互助 · ${SITE_NAME} · ${SITE_HOME}`;

export async function renderShareImage({ content, width = 600 }: ShareImage): Promise<Blob> {
  const frame = document.createElement("div");
  frame.className = "share-image-export";
  frame.style.width = `${width}px`;
  frame.setAttribute("aria-hidden", "true");
  frame.inert = true;
  const footer = document.createElement("footer");
  footer.className = "share-image-credit";
  footer.textContent = SHARE_FOOTER;
  frame.append(content, footer);

  for (const item of content.querySelectorAll("[id]")) item.removeAttribute("id");
  for (const image of content.querySelectorAll("img")) image.loading = "eager";
  document.body.append(frame);
  try {
    const [{ default: html2canvas }] = await Promise.all([
      import("html2canvas-pro"),
      document.fonts.ready,
      ...[...content.querySelectorAll("img")].map((image) => image.decode().catch(() => {})),
    ]);
    const height = Math.ceil(frame.getBoundingClientRect().height);
    // Preserve a single image for long lists within browser canvas limits.
    const scale = Math.min(2, 1200 / width, 16_384 / height, Math.sqrt(16_000_000 / (width * height)));
    const canvas = await html2canvas(frame, {
      scale,
      width,
      height,
      backgroundColor: null,
      logging: false,
    });
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        canvas.width = canvas.height = 1;
        if (blob) resolve(blob);
        else reject(new Error("PNG encoding failed"));
      }, "image/png");
    });
  } finally {
    frame.remove();
  }
}
