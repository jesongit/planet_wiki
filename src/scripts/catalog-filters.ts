import { catalogPageHref, catalogPageSize, type CatalogKind } from "../lib/catalog-page";
import { catalogSearchQuery } from "../lib/catalog-search";
import { FurnitureCatalogChanged } from "../lib/furniture-search";
import { catalogCards } from "./entry-actions";
import { filters } from "./filters";

export function initCatalogFilters(root: HTMLElement) {
  if (!catalogCards) {
    filters(root);
    return;
  }
  const grid = catalogCards;
  const kind = root.dataset.filters as CatalogKind;
  const currentPage = Number(root.dataset.catalogPage);
  const fullHref = root.dataset.catalogFullHref;
  const furnitureIndex = kind === "furniture" ? grid.dataset.furnitureSearchIndex : undefined;
  if (!fullHref && !furnitureIndex) {
    filters(root);
    return;
  }
  const searchForm = root.querySelector<HTMLFormElement>(".filter-search-box")!;
  const input = searchForm.querySelector<HTMLInputElement>('input[type="search"]')!;
  let query = catalogSearchQuery(location.search);
  if (query) input.value = query;
  const clear = root.querySelector<HTMLButtonElement>(".filter-clear-btn")!;
  const reset = root.querySelector<HTMLButtonElement>(".filter-reset-btn")!;
  const output = root.querySelector<HTMLOutputElement>(".count-badge")!;
  const collapse = root.querySelector<HTMLButtonElement>(".filter-collapse-btn")!;
  const collapsible = root.querySelector<HTMLElement>(".filter-collapsible")!;
  const status = document.createElement("span");
  status.className = "catalog-pagination-label";
  status.setAttribute("role", "status");
  status.hidden = true;
  const searchAll = document.createElement("button");
  searchAll.className = "filter-reset-btn";
  searchAll.type = "button";
  searchAll.textContent = "搜索完整图鉴";
  searchAll.hidden = true;
  searchAll.addEventListener("click", loadAll);
  const retry = document.createElement("button");
  retry.className = "filter-reset-btn";
  retry.type = "button";
  retry.textContent = "重试载入";
  retry.hidden = true;
  if (!furnitureIndex) output.after(searchAll);
  root.append(status);
  if (furnitureIndex) root.append(retry);

  let loading = false;
  let exactRequest: AbortController | undefined;
  let originalCards: Element[] | undefined;
  const itemIds = root.dataset.catalogItemIds!.split(",");
  const aliases: Record<string, string> = JSON.parse(root.dataset.catalogItemAliases ?? "{}");
  const lookupIds: string[] = root.dataset.catalogLookupIds ? JSON.parse(root.dataset.catalogLookupIds) : itemIds;
  const cardId = (id: string) => kind === "shop" ? id : `item-${id}`;
  const pageFor = (index: number) => Math.floor(index / catalogPageSize) + 1;
  const staticPagers = grid.closest("main")!.querySelectorAll<HTMLElement>("[data-catalog-static-pagination]");
  const pendingClicks: HTMLButtonElement[] = [];

  function showCollapse(collapsed: boolean) {
    collapsible.hidden = collapsed;
    collapsible.setAttribute("data-ready", "");
    collapse.setAttribute("aria-expanded", String(!collapsed));
    collapse.textContent = collapsed ? "展开筛选 ▾" : "收起筛选 ▴";
  }

  async function cardDocument(path: string, signal?: AbortSignal) {
    const response = await fetch(path, { signal });
    if (!response.ok) throw Error(`Catalog response ${response.status}`);
    const template = document.createElement("template");
    template.innerHTML = await response.text();
    return template.content;
  }

  function followHash() {
    const hash = location.hash;
    if (kind === "shop" && /^#tab-\d+$/.test(hash)) {
      loadAll();
      return;
    }
    const id = (kind === "shop" ? /^#(\d+)$/.exec(hash) : new RegExp(`^#(?:item-|entry-${kind}-)(\\d+)$`).exec(hash))?.[1];
    if (!id) return;
    const targetId = aliases[id] ?? id;
    const index = itemIds.indexOf(targetId);
    if (index < 0) return;
    const anchor = `#${cardId(targetId)}`;
    const page = pageFor(index);
    if (page !== currentPage) {
      location.replace(catalogPageHref(kind, page) + location.search + anchor);
      return;
    }
    if (hash !== anchor) location.replace(anchor);
    if (kind === "shop") {
      const target = document.getElementById(cardId(targetId));
      grid.querySelector(".is-highlight")?.classList.remove("is-highlight");
      target?.classList.add("is-highlight");
    }
  }

  function exactItemIndexes(query: string) {
    const number = /^(?:(?:id\s*[:：]|[#＃])\s*)?(\d+)$/i.exec(query)?.[1];
    if (number) {
      const id = number.replace(/^0+(?=\d)/, "");
      return itemIds.flatMap((itemId, index) =>
        itemId === id || aliases[id] === itemId || lookupIds[index].split(" ").includes(id) ? [index] : []);
    }
    if (!root.dataset.catalogItemNames) return [];
    const names = (JSON.parse(root.dataset.catalogItemNames) as string[]).map((name) => name.toLowerCase());
    const text = query.toLowerCase();
    if (names.some((name) => name !== text && name.includes(text))) return [];
    return names.flatMap((name, index) => name === text ? [index] : []);
  }

  async function loadExact(indexes: number[], pages: Set<number>) {
    const controller = new AbortController();
    exactRequest = controller;
    status.textContent = "正在定位图鉴条目…";
    status.hidden = false;
    grid.setAttribute("aria-busy", "true");
    try {
      const documents = new Map<number, Document | DocumentFragment>([[currentPage, document]]);
      await Promise.all([...pages].filter((page) => page !== currentPage).map(async (page) => {
        documents.set(page, await cardDocument(catalogPageHref(kind, page), controller.signal));
      }));
      if (controller.signal.aborted) return;
      const cards = indexes.map((index) => {
        const id = itemIds[index];
        const card = documents.get(pageFor(index))?.getElementById(cardId(id));
        if (!card || (card.dataset.catalogItemId ?? card.dataset.id) !== id) throw Error("Missing catalog entry");
        return card;
      });
      originalCards = Array.from(grid.children);
      grid.replaceChildren(...cards);
      staticPagers.forEach((pager) => { pager.hidden = true; });
      output.textContent = `共 ${cards.length} / ${itemIds.length}`;
      reset.hidden = false;
      searchAll.hidden = false;
      status.hidden = true;
      document.dispatchEvent(new Event("catalogpagechange"));
    } catch {
      if (!controller.signal.aborted) loadAll();
    } finally {
      if (exactRequest === controller) {
        exactRequest = undefined;
        grid.removeAttribute("aria-busy");
      }
    }
  }

  function clearSearch() {
    if (furnitureIndex) {
      pendingClicks.length = 0;
      retry.hidden = true;
    }
    exactRequest?.abort();
    exactRequest = undefined;
    status.hidden = true;
    if (!loading) grid.removeAttribute("aria-busy");
    reset.hidden = true;
    searchAll.hidden = true;
    if (!originalCards) return;
    grid.replaceChildren(...originalCards);
    originalCards = undefined;
    staticPagers.forEach((pager) => { pager.hidden = false; });
    output.textContent = `共 ${itemIds.length} / ${itemIds.length}`;
    document.dispatchEvent(new Event("catalogpagechange"));
  }

  async function loadFurniture(indexHref: string) {
    loading = true;
    retry.hidden = true;
    status.textContent = "正在载入家具筛选索引…";
    status.hidden = false;
    grid.setAttribute("aria-busy", "true");
    try {
      const { furnitureFilterSource } = await import("./furniture-filter-source");
      const source = await furnitureFilterSource(indexHref, itemIds, grid, status, retry);
      status.hidden = true;
      if (!query && !pendingClicks.length) return;
      const wasCollapsed = collapsible.hidden;
      root.removeEventListener("click", onClick);
      input.removeEventListener("input", syncClear);
      searchForm.removeEventListener("submit", onSubmit);
      window.removeEventListener("hashchange", followHash);
      filters(root, query, undefined, source);
      if (wasCollapsed !== collapsible.hidden) collapse.click();
      pendingClicks.splice(0).forEach((button) => button.click());
    } catch (error) {
      const reloadPage = error instanceof FurnitureCatalogChanged;
      status.textContent = reloadPage ? "家具图鉴已更新，请重新载入页面。" : "家具筛选索引载入失败。";
      status.hidden = false;
      retry.textContent = reloadPage ? "重新载入页面" : "重试载入";
      retry.onclick = reloadPage ? () => location.reload() : loadAll;
      retry.hidden = false;
    } finally {
      loading = false;
      grid.removeAttribute("aria-busy");
    }
  }

  function loadAll() {
    if (loading) return;
    if (furnitureIndex) {
      void loadFurniture(furnitureIndex);
      return;
    }
    if (!fullHref) return;
    exactRequest?.abort();
    exactRequest = undefined;
    status.textContent = "正在载入完整图鉴…";
    status.hidden = false;
    grid.setAttribute("aria-busy", "true");
    loading = true;
    void cardDocument(fullHref).then((content) => {
      const full = content.querySelector<HTMLElement>("[data-catalog-cards]");
      if (!full?.querySelector("[data-name]")) throw Error("Missing catalog entries");
      const wasCollapsed = collapsible.hidden;
      root.removeEventListener("click", onClick);
      input.removeEventListener("input", syncClear);
      searchForm.removeEventListener("submit", onSubmit);
      searchAll.remove();
      window.removeEventListener("hashchange", followHash);
      filters(root, query, full);
      if (wasCollapsed !== collapsible.hidden) collapse.click();
      pendingClicks.splice(0).forEach((button) => button.click());
      status.hidden = true;
    }).catch(() => {
      pendingClicks.length = 0;
      status.textContent = "完整图鉴载入失败，可再次操作重试。";
      loading = false;
    }).finally(() => grid.removeAttribute("aria-busy"));
  }

  function onClick(event: MouseEvent) {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>("button");
    if (button === collapse) {
      showCollapse(!collapsible.hidden);
    } else if (button === clear || button === reset) {
      input.value = query = "";
      syncClear();
      clearSearch();
      input.focus();
    } else if (button?.matches(".filter-pill, .filter-now-btn")) {
      pendingClicks.push(button);
      loadAll();
    }
  }

  function syncClear() {
    clear.hidden = !input.value.trim() && !query;
  }

  function onSubmit(event: SubmitEvent) {
    event.preventDefault();
    query = input.value.trim();
    syncClear();
    if (query) loadAll();
    else clearSearch();
  }

  showCollapse(matchMedia("(max-width: 760px)").matches);
  root.addEventListener("click", onClick);
  input.addEventListener("input", syncClear);
  searchForm.addEventListener("submit", onSubmit);
  window.addEventListener("hashchange", followHash);
  followHash();
  syncClear();
  if (loading || (kind === "creatures" && new URLSearchParams(location.search).get("now") === "1")) {
    loadAll();
  } else if (query) {
    if (furnitureIndex) {
      loadAll();
      return;
    }
    const indexes = exactItemIndexes(query);
    const pages = new Set(indexes.map(pageFor));
    if (pages.size > 0 && pages.size <= 3) void loadExact(indexes, pages);
    else loadAll();
  }
}
