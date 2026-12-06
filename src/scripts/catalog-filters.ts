import { catalogPageHref, catalogPageSize, type CatalogKind } from "../lib/catalog-page";
import { catalogSearchQuery } from "../lib/catalog-search";
import { catalogCards } from "./entry-actions";
import { filters } from "./filters";
import { collected } from "./journal";

export function initCatalogFilters(root: HTMLElement) {
  if (!catalogCards) {
    filters(root);
    return;
  }
  const grid = catalogCards;
  const kind = root.dataset.filters as CatalogKind;
  const currentPage = Number(root.dataset.catalogPage);

  function followHash() {
    const match = location.hash.match(new RegExp(`^#(?:item-|entry-${kind}-)(\\d+)$`));
    if (!match) return;
    const id = match[1];
    const anchor = `#item-${id}`;
    if (document.getElementById(anchor.slice(1))) {
      if (location.hash !== anchor) location.replace(anchor);
      return;
    }
    const itemIds = root.dataset.catalogItemIds?.split(",");
    const index = itemIds?.indexOf(id) ?? -1;
    if (index >= 0) {
      const page = Math.floor(index / catalogPageSize) + 1;
      if (page !== currentPage) location.replace(catalogPageHref(kind, page) + location.search + anchor);
    }
  }

  window.addEventListener("hashchange", followHash);
  followHash();
  const href = root.dataset.catalogFullHref;
  if (!href) {
    filters(root);
    return;
  }
  const fullHref = href;
  const input = root.querySelector<HTMLInputElement>('input[type="search"]')!;
  input.value = catalogSearchQuery(location.search) || input.value;
  const clear = root.querySelector<HTMLButtonElement>(".filter-clear-btn")!;
  const collapse = root.querySelector<HTMLButtonElement>(".filter-collapse-btn")!;
  const collapsible = root.querySelector<HTMLElement>(".filter-collapsible")!;
  const status = document.createElement("span");
  status.className = "catalog-pagination-label";
  status.setAttribute("role", "status");
  status.hidden = true;
  root.append(status);

  let loading = false;
  const pendingClicks: HTMLButtonElement[] = [];

  function showCollapse(collapsed: boolean) {
    collapsible.hidden = collapsed;
    collapsible.setAttribute("data-ready", "");
    collapse.setAttribute("aria-expanded", String(!collapsed));
    collapse.textContent = collapsed ? "展开筛选 ▾" : "收起筛选 ▴";
  }

  function loadAll() {
    if (loading) return;
    status.textContent = "正在载入完整图鉴…";
    status.hidden = false;
    grid.setAttribute("aria-busy", "true");
    loading = true;
    void fetch(fullHref).then(async (response) => {
      if (!response.ok) throw Error(`Catalog response ${response.status}`);
      const template = document.createElement("template");
      template.innerHTML = await response.text();
      const full = template.content.querySelector("[data-catalog-cards]");
      if (!full?.querySelector("[data-name]")) throw Error("Missing catalog entries");
      const wasCollapsed = collapsible.hidden;
      root.removeEventListener("click", onClick);
      input.removeEventListener("input", onInput);
      document.removeEventListener("journalchange", loadForMarks);
      grid.replaceChildren(...full.children);
      filters(root, input.value);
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
    } else if (button === clear) {
      input.value = "";
      clear.hidden = true;
      input.focus();
    } else if (button?.classList.contains("filter-pill")) {
      pendingClicks.push(button);
      loadAll();
    }
  }

  function onInput() {
    clear.hidden = !input.value.trim();
    if (!clear.hidden) loadAll();
  }

  const itemIds = root.dataset.catalogItemIds!.split(",");
  function loadForMarks() {
    if (itemIds.some((id) => collected(kind, id))) loadAll();
  }

  showCollapse(matchMedia("(max-width: 760px)").matches);
  root.addEventListener("click", onClick);
  input.addEventListener("input", onInput);
  document.addEventListener("journalchange", loadForMarks);
  if (input.value.trim()) onInput();
  else loadForMarks();
}
