const marketLinks = '.main-nav a[href="/mutual/"], .drawer-nav a[href="/mutual/"]';

function prefetchMarket(event: Event) {
  if (!(event.target instanceof Element && event.target.closest(marketLinks))) return;

  void (async () => {
    const { loadCatalog, requestMarketSnapshot, writeMarketSnapshot } = await import("./market-shared");
    void loadCatalog(document.body.dataset.marketCatalogVersion!).catch(() => {});
    writeMarketSnapshot("crops", await requestMarketSnapshot("crops"));
  })().catch(() => {});
}

document.addEventListener("pointerenter", prefetchMarket, true);
document.addEventListener("focusin", prefetchMarket);
document.addEventListener("pointerdown", prefetchMarket);
