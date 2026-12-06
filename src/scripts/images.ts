// Retry transient image failures without creating an unbounded request loop.
const attempts = new WeakMap<HTMLImageElement, number>();
const pending = new WeakSet<HTMLImageElement>();

function retry(img: HTMLImageElement) {
  const src = img.getAttribute("src");
  if (!src || !src.startsWith("/assets/") || pending.has(img)) return;
  const count = attempts.get(img) || 0;
  if (count >= 2) return;
  attempts.set(img, count + 1);
  pending.add(img);
  window.setTimeout(() => {
    pending.delete(img);
    if (img.isConnected && img.getAttribute("src") === src && !img.naturalWidth) {
      img.src = src;
    }
  }, count ? 2000 : 800);
}

document.addEventListener("error", (event) => {
  if (event.target instanceof HTMLImageElement) retry(event.target);
}, true);

// A cached failure can precede module startup; successful lazy images are left alone.
for (const img of document.images) {
  if (img.complete && !img.naturalWidth) retry(img);
}

window.addEventListener("online", () => {
  for (const img of document.images) {
    if (img.complete && !img.naturalWidth) {
      attempts.delete(img);
      retry(img);
    }
  }
});
