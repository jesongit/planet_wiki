// 格连商店 /mutual/shop/ ：贴纸 chips 式的发布编辑器 + 以物品为卡的展示区。规格见 docs/mutual-market-plan.md §3、§4。
import { isShareableShopItem, PERSONAL_SHOP_SHELF } from "../../functions/_lib/catalog";
import { shopPeriod } from "../../functions/_lib/period";
import { catalogPageNumbers } from "../lib/catalog-page";
import { searchQuery } from "./search-query";
import { initMyShop, type ShopChipItem } from "./market-my-shop";
import {
  LIMITS,
  PUBLIC_LIST_LIMITS,
  ApiError,
  createCombobox,
  createMarketCard,
  createMarketItemIcon,
  createMarketRow,
  createMarketCountdown,
  el,
  fetchShop,
  initDialog,
  initProfile,
  loadCatalog,
  onMarketSnapshot,
  priceFragment,
  readMarketSnapshot,
  readProfile,
  request,
  requestMarketSnapshot,
  toast,
  writeMarketSnapshot,
  writeProfile,
  type MarketCatalog,
  type MarketResponse,
  type MarketTotals,
  type ShopPost,
} from "./market-shared";

type Item = MarketCatalog["shop"]["items"][number];
type Entry = ShopPost["items"][number];
type Owner = { post: ShopPost; entry: Entry };

const PAGE_SIZE = 24;
const SEED_CHECKLIST_KEY = "planet:market:shop:seed-checklist";

function initSeedChecklist(checklist: HTMLElement) {
  const buttons = new Map<number, HTMLButtonElement>();
  for (const button of checklist.querySelectorAll<HTMLButtonElement>("[data-seed-id]")) {
    buttons.set(Number(button.dataset.seedId), button);
  }

  let period = "";
  let ids = new Set<number>();
  let resetTimer: number | undefined;

  function save() {
    try {
      localStorage.setItem(SEED_CHECKLIST_KEY, JSON.stringify({ period, ids: [...ids] }));
    } catch {
      // 存储不可用时，当前页面仍可标记。
    }
  }

  function syncPeriod() {
    const now = Date.now();
    const { period: currentPeriod, resetAt } = shopPeriod(now);
    if (period === currentPeriod) return;
    period = currentPeriod;
    // 倒计时按服务器时间校准，本地记录也要在本地周期切换时更新。
    window.clearTimeout(resetTimer);
    resetTimer = window.setTimeout(syncPeriod, Date.parse(resetAt) - now);
    ids = new Set();
    try {
      const stored: { period?: string; ids?: unknown } | null = JSON.parse(localStorage.getItem(SEED_CHECKLIST_KEY) ?? "null");
      if (stored?.period === period && Array.isArray(stored.ids)) {
        ids = new Set(stored.ids.filter((id): id is number => typeof id === "number" && buttons.has(id)));
      }
    } catch {
      // 过期、无效或无法读取的记录均从空列表开始。
    }
    for (const [id, button] of buttons) button.setAttribute("aria-pressed", String(ids.has(id)));
    save();
  }

  for (const [id, button] of buttons) {
    button.addEventListener("click", () => {
      syncPeriod();
      if (!ids.delete(id)) ids.add(id);
      button.setAttribute("aria-pressed", String(ids.has(id)));
      save();
    });
  }
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) syncPeriod();
  });
  window.addEventListener("pageshow", syncPeriod);
  syncPeriod();
  return syncPeriod;
}

const root = document.querySelector<HTMLElement>('[data-market-page="shop"]');
if (root) void boot();

async function boot() {
  // 发布入口在页头，发布表单在 <dialog> 弹窗里；列表始终可见，不依赖 data-market-ui
  const openButton = root!.querySelector<HTMLButtonElement>("[data-open-publish]")!;
  const dialog = root!.querySelector<HTMLDialogElement>("[data-market-dialog]");
  const productSearch = root!.querySelector<HTMLElement>("[data-product-search]")!;
  const chipsBox = root!.querySelector<HTMLElement>("[data-selected-products]")!;
  const publishButton = root!.querySelector<HTMLButtonElement>("[data-publish]")!;
  const listBox = root!.querySelector<HTMLElement>("[data-list]")!;
  const cardTemplate = root!.querySelector<HTMLTemplateElement>("[data-market-card]")!;
  const tabsBox = root!.querySelector<HTMLElement>("[data-tabs]")!;
  const searchInput = root!.querySelector<HTMLInputElement>("[data-search]")!;
  const filterCount = root!.querySelector<HTMLOutputElement>("[data-filter-count]")!;
  const resetFilters = root!.querySelector<HTMLButtonElement>("[data-reset-filters]")!;
  const catalogError = root!.querySelector<HTMLElement>("[data-catalog-error]")!;
  const emptyEl = root!.querySelector<HTMLElement>("[data-empty]")!;
  const noMatchEl = root!.querySelector<HTMLElement>("[data-no-match]")!;
  const loadError = root!.querySelector<HTMLElement>("[data-load-error]")!;
  const countdownEl = root!.querySelector<HTMLElement>("[data-countdown]")!;
  const countPill = root!.querySelector<HTMLElement>("[data-count-pill]")!;
  const pager = root!.querySelector<HTMLElement>("[data-market-pager]")!;
  const pageLabel = pager.querySelector<HTMLElement>("[data-page-label]")!;
  const pageNumbers = pager.querySelector<HTMLOListElement>("[data-page-numbers]")!;
  const prevPage = pager.querySelector<HTMLButtonElement>("[data-page-prev]")!;
  const nextPage = pager.querySelector<HTMLButtonElement>("[data-page-next]")!;

  const syncSeedPeriod = initSeedChecklist(root!.querySelector<HTMLElement>("[data-seed-checklist]")!);
  const countdown = createMarketCountdown(countdownEl, "shop");
  const itemById = new Map<number, Item>();
  const myShop = initMyShop(root!, countdown.now, productChip);
  countdown.onReset = () => {
    syncSeedPeriod();
    myShop.syncPeriod();
  };
  const catalogRequest = loadCatalog(document.body.dataset.marketCatalogVersion!);
  const initialPosts = requestMarketSnapshot("shop");
  // 目录加载期间也接住请求失败，refresh 会显示原来的错误。
  void initialPosts.catch(() => {});

  let catalog: MarketCatalog;
  try {
    catalog = await catalogRequest;
  } catch {
    catalogError.hidden = false;
    return;
  }

  const items = catalog.shop.items.filter(isShareableShopItem).map((item) => ({
    ...item,
    tabs: item.tabs.filter((tab) => tab !== PERSONAL_SHOP_SHELF),
  }));
  catalogError.hidden = items.length > 0;
  for (const item of items) itemById.set(item.itemId, item);
  myShop.syncPeriod();
  // 货架页签顺序：按目录里物品 tabs 的首次出现顺序
  const tabOrder: string[] = [];
  for (const item of items) for (const tab of item.tabs) if (!tabOrder.includes(tab)) tabOrder.push(tab);

  const profile = initProfile(root!.querySelector("[data-market-profile]"));
  const saved = readProfile();
  if (saved.nick || saved.starCode || saved.uid) profile.fill(saved);

  const chips = new Map<number, { node: HTMLElement; inside: boolean }>();
  const productOptions = items.map(({ itemId, name, icon, qualityRank }) => ({ value: itemId, label: name, icon, qualityRank }));

  const combo = createCombobox({
    label: "搜索并选择商品",
    placeholder: "商品名、ID 或拼音首字母…",
    items: productOptions,
    onSelect: (itemId) => {
      const item = itemId === undefined ? undefined : itemById.get(itemId);
      if (!item || chips.has(item.itemId)) return;
      combo.set(undefined);
      if (chips.size >= LIMITS.shopItems) {
        toast(`单次最多提交 ${LIMITS.shopItems} 件商品`);
        return;
      }
      const chip = buildChip(item);
      chips.set(item.itemId, chip);
      chipsBox.append(chip.node);
      syncComboOptions();
    },
  });
  combo.root.querySelector("input")?.setAttribute("aria-describedby", "market-shop-position-help");
  productSearch.append(combo.root);

  function syncComboOptions() {
    combo.setOptions(productOptions.filter(({ value }) => !chips.has(value)));
  }

  function productChip(item: ShopChipItem) {
    const node = el("div", "market-chip");
    node.dataset.itemId = String(item.itemId);
    const icon = createMarketItemIcon(item.icon, itemById.get(item.itemId)?.qualityRank, "market-icon");
    if (icon) node.append(icon);
    node.append(el("span", "market-chip-name", item.name));
    if (item.price != null) {
      const ref = el("span", "market-chip-ref");
      ref.append(priceFragment(item.price)!);
      node.append(ref);
    }
    return node;
  }

  function buildChip(item: Item) {
    const node = productChip(item);
    const chip = { node, inside: false };
    const inside = el("button", "icon-btn market-chip-inside", "内");
    inside.type = "button";
    inside.title = "标记为商店内部";
    inside.setAttribute("aria-label", `${item.name}：商店内部`);
    inside.setAttribute("aria-pressed", "false");
    inside.addEventListener("click", () => {
      chip.inside = !chip.inside;
      inside.setAttribute("aria-pressed", String(chip.inside));
    });
    node.append(inside);
    const remove = el("button", "icon-btn", "✕");
    remove.type = "button";
    remove.setAttribute("aria-label", `移除 ${item.name}`);
    remove.title = "移除";
    remove.addEventListener("click", () => removeChip(item.itemId));
    node.append(remove);
    return chip;
  }

  function removeChip(itemId: number) {
    const chip = chips.get(itemId);
    if (!chip) return;
    chip.node.remove();
    chips.delete(itemId);
    syncComboOptions();
  }

  function clearSelection() {
    chips.clear();
    combo.set(undefined);
    chipsBox.replaceChildren();
    syncComboOptions();
  }

  // ---------- 状态 ----------
  let period = "";
  let posts: ShopPost[] | undefined;
  let totals: MarketTotals | undefined;
  const ownersByItem = new Map<number, Owner[]>();
  let activeTab = "";
  let selectedSeed: number | undefined;
  const seedFilters = root!.querySelectorAll<HTMLButtonElement>("[data-seed-filter]");
  let page = 1;
  let busy = false;

  // ---------- 发布弹窗 ----------
  openButton.hidden = false;
  const marketDialog = initDialog({
    dialog,
    openButton,
    onOpen: () => {
      profile.refreshHistory();
      clearSelection();
    },
    onClosed: clearSelection,
  });

  // ---------- 渲染 ----------
  const shelfButtons = ["", ...tabOrder].map((tab) => {
    const button = el("button", "filter-pill", tab || "全部");
    button.type = "button";
    button.addEventListener("click", () => {
      activeTab = tab;
      page = 1;
      syncFilters();
      render();
    });
    return { tab, button };
  });

  function syncFilters() {
    for (const { tab, button } of shelfButtons) {
      button.classList.toggle("active", tab === activeTab);
      button.setAttribute("aria-pressed", String(tab === activeTab));
    }
    for (const button of seedFilters) {
      button.setAttribute("aria-pressed", String(Number(button.dataset.seedFilter) === selectedSeed));
    }
    resetFilters.hidden = !activeTab && !searchInput.value;
  }

  function changePage(number: number) {
    if (number === page) return;
    page = number;
    render();
    pageNumbers.querySelector<HTMLButtonElement>('[aria-current="page"]')?.focus({ preventScroll: true });
  }

  function renderPager(count: number, pages: number, start: number) {
    pager.hidden = count === 0;
    prevPage.disabled = page === 1;
    nextPage.disabled = page >= pages;
    pageNumbers.replaceChildren();
    if (!count) return;

    pageLabel.textContent = `${start + 1}–${Math.min(start + PAGE_SIZE, count)} / ${count} 件 · 第 ${page}/${pages} 页`;
    let previous = 0;
    for (const number of catalogPageNumbers(page, pages)) {
      if (number - previous > 1) {
        const gap = el("li", "catalog-pagination-gap", "…");
        gap.setAttribute("aria-hidden", "true");
        pageNumbers.append(gap);
      }
      const button = el("button", number === page ? "page-btn active" : "page-btn", String(number));
      button.type = "button";
      button.setAttribute("aria-label", `第 ${number} 页`);
      if (number === page) button.setAttribute("aria-current", "page");
      button.addEventListener("click", () => changePage(number));
      const item = el("li");
      item.append(button);
      pageNumbers.append(item);
      previous = number;
    }
  }

  function render() {
    if (!posts) return;
    const { text: term, matches: matchesQuery } = searchQuery(searchInput.value);
    const matches: { item: Item; ranked: Owner[] }[] = [];
    let total = 0;
    for (const item of items) {
      const ranked = ownersByItem.get(item.itemId);
      if (!ranked) continue;
      total += 1;
      if (selectedSeed !== undefined && item.itemId !== selectedSeed) continue;
      if (activeTab && !item.tabs.includes(activeTab)) continue;
      if (selectedSeed === undefined && term && !matchesQuery(item.name, "", item.itemId)
        && !ranked.some(({ post }) => matchesQuery(post.profile.nick, "", [post.id, post.profile.uid, post.profile.starCode].join(" ")))) continue;
      matches.push({ item, ranked });
    }

    const pages = Math.ceil(matches.length / PAGE_SIZE);
    page = Math.max(1, Math.min(page, pages));
    const start = (page - 1) * PAGE_SIZE;
    const cards = document.createDocumentFragment();
    for (const { item, ranked } of matches.slice(start, start + PAGE_SIZE)) {
      const { card, list } = createMarketCard(cardTemplate, item, ranked, item.price);
      for (const { post, entry } of ranked) {
        const shopPosition = entry.inside === true ? "inside" : "outside";
        list.append(createMarketRow({ post, shopPosition }));
      }
      cards.append(card);
    }
    listBox.replaceChildren(cards);
    renderPager(matches.length, pages, start);
    filterCount.textContent = `共 ${matches.length} / ${total}`;
    filterCount.hidden = false;
    countPill.textContent = `${totals?.items ?? total} 件商品 · ${totals?.posts ?? posts.length} 家商店`;
    emptyEl.hidden = items.length === 0 || total > 0;
    noMatchEl.hidden = total === 0 || matches.length > 0;
  }

  prevPage.addEventListener("click", () => changePage(page - 1));
  nextPage.addEventListener("click", () => changePage(page + 1));
  for (const button of seedFilters) {
    button.addEventListener("click", () => {
      const id = Number(button.dataset.seedFilter);
      selectedSeed = selectedSeed === id ? undefined : id;
      searchInput.value = selectedSeed === undefined ? "" : button.dataset.seedName!;
      activeTab = "";
      page = 1;
      syncFilters();
      render();
    });
  }
  searchInput.addEventListener("input", () => {
    selectedSeed = undefined;
    page = 1;
    syncFilters();
    render();
  });
  resetFilters.addEventListener("click", () => {
    activeTab = "";
    searchInput.value = "";
    searchInput.dispatchEvent(new Event("input", { bubbles: true }));
    searchInput.focus();
  });

  let shownAt = -Infinity;
  function showList(data: MarketResponse<ShopPost>) {
    const at = Date.parse(data.now);
    if (at <= shownAt) return;
    shownAt = at;
    if (period && period !== data.period) clearSelection();
    period = data.period;
    posts = data.posts;
    totals = data.totals;
    ownersByItem.clear();
    for (const post of posts) {
      for (const entry of post.items) {
        let owners = ownersByItem.get(entry.itemId);
        if (!owners) ownersByItem.set(entry.itemId, owners = []);
        owners.push({ post, entry });
      }
    }
    for (const owners of ownersByItem.values()) {
      owners.sort((a, b) => b.entry.updatedAt - a.entry.updatedAt);
      if (owners.length > PUBLIC_LIST_LIMITS.shop) owners.length = PUBLIC_LIST_LIMITS.shop;
    }
    render();
  }

  let refreshId = 0;
  async function refresh(request = requestMarketSnapshot("shop")) {
    const id = ++refreshId;
    try {
      const data = await request;
      if (id !== refreshId || Date.parse(data.now) <= shownAt) return;
      countdown.sync(data.now, data.resetAt);
      syncSeedPeriod();
      myShop.syncPeriod();
      if (id !== refreshId) return;
      showList(data);
      loadError.hidden = true;
      writeMarketSnapshot("shop", data);
    } catch (error) {
      if (id !== refreshId) return;
      loadError.hidden = false;
      loadError.textContent = error instanceof Error ? error.message : "商店信息加载失败，请稍后再试";
    }
  }

  // ---------- 发布 ----------
  publishButton.addEventListener("click", async () => {
    if (busy) return;
    const who = profile.validate();
    if (!who) return;
    const selected = Array.from(chips, ([itemId, { inside }]) => ({ itemId, inside }));
    if (!selected.length) {
      toast("先添加至少一件商品");
      return;
    }
    busy = true;
    publishButton.disabled = true;
    try {
      const { post } = await request<{ post: ShopPost }>("/api/market/shop", {
        method: "POST",
        body: JSON.stringify({ profile: who, items: selected }),
      });
      writeProfile(who);
      myShop.record(post, itemById, new Set(selected.map(({ itemId }) => itemId)));
      marketDialog.close();
      toast("商店已发布，谢谢谷民分享 ✦");
      await refresh(fetchShop(true));
    } catch (error) {
      handleError(error);
    } finally {
      busy = false;
      publishButton.disabled = false;
    }
  });

  function handleError(error: unknown) {
    if (error instanceof ApiError) {
      if (error.field === "nick" || error.field === "starCode" || error.field === "uid") profile.showError(error.message, error.field);
      else toast(error.message);
    } else {
      toast("操作没有成功，请稍后再试");
    }
  }

  tabsBox.append(...shelfButtons.map(({ button }) => button));
  syncFilters();
  countdown.onReset = () => {
    syncSeedPeriod();
    myShop.syncPeriod();
    clearSelection();
    posts = [];
    totals = undefined;
    ownersByItem.clear();
    page = 1;
    render();
    void refresh();
  };
  const cached = readMarketSnapshot("shop");
  if (cached) showList(cached);
  onMarketSnapshot("shop", (data) => {
    showList(data);
    loadError.hidden = true;
  });
  await refresh(initialPosts);
}
