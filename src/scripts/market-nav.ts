const marketLinks = '.main-nav a[href^="/mutual/"], .drawer-nav a[href^="/mutual/"]';

function prefetchMarket(event: Event) {
  if (!(event.target instanceof Element)) return;
  const href = event.target.closest(marketLinks)?.getAttribute("href");
  const kind = href === "/mutual/crops/" ? "crops" : href === "/mutual/shop/" ? "shop" : undefined;
  if (!kind) return;

  void (async () => {
    const { loadCatalog, requestMarketSnapshot, writeMarketSnapshot } = await import("./market-shared");
    void loadCatalog(document.body.dataset.marketCatalogVersion!).catch(() => {});
    if (kind === "crops") {
      void requestMarketSnapshot("consignments")
        .then((data) => writeMarketSnapshot("consignments", data))
        .catch(() => {});
    }
    writeMarketSnapshot(kind, await requestMarketSnapshot(kind));
  })().catch(() => {});
}

document.addEventListener("pointerenter", prefetchMarket, true);
document.addEventListener("focusin", prefetchMarket);
document.addEventListener("pointerdown", prefetchMarket);
