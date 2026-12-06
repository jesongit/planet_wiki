// 格连商店 /mutual/shop/ ：贴纸 chips 式的发布编辑器 + 以物品为卡的展示区。规格见 docs/mutual-market-plan.md §3、§4。
import { shopPeriod } from "../../functions/_lib/period";
import { searchQuery } from "./search-query";
import {
  LIMITS,
  PUBLIC_LIST_LIMITS,
  ApiError,
  byVotes,
  createCombobox,
  createMarketCard,
  createMarketRow,
  createMarketCountdown,
  el,
  fetchShop,
  iconUrl,
  identityKey,
  initDialog,
  initProfile,
  loadCatalog,
  priceFragment,
  readProfile,
  request,
  toast,
  writeProfile,
  type MarketCatalog,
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
  const shelvesBox = root!.querySelector<HTMLElement>("[data-shelves]")!;
  const publishButton = root!.querySelector<HTMLButtonElement>("[data-publish]")!;
  const listBox = root!.querySelector<HTMLElement>("[data-list]")!;
  const cardTemplate = root!.querySelector<HTMLTemplateElement>("[data-market-card]")!;
  const tabsBox = root!.querySelector<HTMLElement>("[data-tabs]")!;
  const searchInput = root!.querySelector<HTMLInputElement>("[data-search]")!;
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
  countdown.onReset = syncSeedPeriod;
  const catalogRequest = loadCatalog();
  const initialPosts = fetchShop();
  // 目录加载期间也接住请求失败，refresh 会显示原来的错误。
  void initialPosts.catch(() => {});

  let catalog: MarketCatalog;
  try {
    catalog = await catalogRequest;
  } catch {
    catalogError.hidden = false;
    return;
  }

  const items = catalog.shop.items;
  catalogError.hidden = items.length > 0;
  const itemById = new Map<number, Item>(items.map((item) => [item.itemId, item] as const));
  // 货架页签顺序：按目录里物品 tabs 的首次出现顺序
  const tabOrder: string[] = [];
  for (const item of items) for (const tab of item.tabs) if (!tabOrder.includes(tab)) tabOrder.push(tab);

  const profile = initProfile(root!.querySelector("[data-market-profile]"));
  const saved = readProfile();
  if (saved.nick || saved.starCode || saved.uid) profile.fill(saved);

  // ---------- 编辑器：每个货架各一个搜索下拉 + 已选 chips ----------
  const SHELVES = ["服饰家居", "备忘所需", "杂货小物", "星球建设", "缤纷园艺"] as const;
  const itemLimitMessage = `单次最多提交 ${LIMITS.shopItems} 件商品`;

  /** 一件商品只算一件：记录它在各所属货架下的 chip 节点，移除时一起去掉 */
  const chips = new Map<number, { nodes: HTMLElement[] }>();

  /** 每个货架一个下拉，只列 tabs 含该货架且还没选的商品 */
  function createShelf(shelf: string) {
    const section = el("section", "market-shelf");
    section.setAttribute("aria-label", shelf);
    const title = el("h3", "market-shelf-title");
    const star = el("img", "official-star-bullet");
    star.src = "/assets/official/star-brown.png";
    star.alt = "";
    title.append(star, el("span", undefined, shelf));
    const comboBox = el("div", "market-shelf-combo");
    const chipsBox = el("div", "market-chips market-shelf-chips");
    chipsBox.dataset.shelfChips = shelf;
    section.append(title, comboBox, chipsBox);
    shelvesBox.append(section);

    const combo = createCombobox({
      label: `${shelf}：搜索并选择商品`,
      placeholder: "商品名、ID 或拼音首字母…",
      items: [],
      onSelect: (itemId) => {
        const item = itemId === undefined ? undefined : itemById.get(itemId);
        if (!item) return;
        if (chips.size >= LIMITS.shopItems) {
          toast(itemLimitMessage);
          return;
        }
        addChip(item);
        syncComboOptions();
      },
    });
    comboBox.append(combo.root);
    return { combo, chipsBox };
  }
  const shelves = SHELVES.map((shelf) => ({ shelf, ...createShelf(shelf) }));

  function syncComboOptions() {
    for (const { shelf, combo } of shelves) {
      combo.setOptions(
        items
          .filter((item) => item.tabs.includes(shelf) && !chips.has(item.itemId))
          .map((item) => ({ value: item.itemId, label: item.name, icon: item.icon })),
      );
    }
  }

  /** 在某个货架下渲染一件已选商品的 chip（§6.2）：图标 + 名称 + 参考价 + ✕，没有价格输入 */
  function buildChip(item: Item) {
    const node = el("div", "market-chip");
    node.dataset.itemId = String(item.itemId);
    const url = iconUrl(item.icon);
    if (url) {
      const img = el("img", "market-icon");
      img.src = url;
      img.alt = "";
      node.append(img);
    }
    node.append(el("span", "market-chip-name", item.name));
    if (item.price != null) {
      const ref = el("span", "market-chip-ref");
      ref.append(priceFragment(item.price)!);
      node.append(ref);
    }
    const remove = el("button", "icon-btn", "✕");
    remove.type = "button";
    remove.setAttribute("aria-label", `移除 ${item.name}`);
    remove.title = "移除";
    remove.addEventListener("click", () => removeChip(item.itemId));
    node.append(remove);
    return node;
  }

  function addChip(item: Item) {
    if (chips.has(item.itemId)) return;
    const nodes: HTMLElement[] = [];
    for (const { shelf, chipsBox } of shelves) {
      if (!item.tabs.includes(shelf)) continue;
      const node = buildChip(item);
      nodes.push(node);
      chipsBox.append(node);
    }
    if (nodes.length) chips.set(item.itemId, { nodes });
  }

  /** 移除一件商品：它在所有货架下的 chip 一起去掉 */
  function removeChip(itemId: number) {
    const record = chips.get(itemId);
    if (!record) return;
    for (const node of record.nodes) node.remove();
    chips.delete(itemId);
    syncComboOptions();
  }

  function clearSelection() {
    chips.clear();
    for (const { combo, chipsBox } of shelves) {
      combo.set(undefined);
      chipsBox.replaceChildren();
    }
    syncComboOptions();
  }

  // ---------- 状态 ----------
  let period = "";
  let posts: ShopPost[] | undefined;
  let totals: MarketTotals | undefined;
  let activeTab = "";
  let page = 1;
  let busy = false;

  const mine = (post: ShopPost) => identityKey(post.profile) === identityKey(profile.get());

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
  function renderTabs() {
    tabsBox.replaceChildren();
    for (const tab of ["", ...tabOrder]) {
      const button = el("button", `flat-tab${tab === activeTab ? " is-active" : ""}`, tab || "全部");
      button.type = "button";
      button.setAttribute("aria-current", tab === activeTab ? "true" : "false");
      button.addEventListener("click", () => {
        activeTab = tab;
        page = 1;
        renderTabs();
        render();
      });
      tabsBox.append(button);
    }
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
    const numbers = new Set([1, pages]);
    for (let number = Math.max(1, Math.min(page - 1, pages - 4)); number <= Math.min(pages, Math.max(page + 1, 4)); number++) {
      numbers.add(number);
    }
    let previous = 0;
    for (const number of [...numbers].sort((a, b) => a - b)) {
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
    const groups = new Map<number, Owner[]>();
    for (const post of posts) {
      for (const entry of post.items) {
        let owners = groups.get(entry.itemId);
        if (!owners) groups.set(entry.itemId, owners = []);
        owners.push({ post, entry });
      }
    }
    for (const item of items) {
      const owners = groups.get(item.itemId);
      if (!owners) continue;
      total += 1;
      if (activeTab && !item.tabs.includes(activeTab)) continue;
      owners.sort((a, b) => byVotes(a.entry, b.entry));
      const ranked = owners.slice(0, PUBLIC_LIST_LIMITS.shop);
      if (term && !matchesQuery(item.name, "", item.itemId)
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
        list.append(createMarketRow({ post, entry, catalogId: item.itemId, isMine: mine(post), onChanged: () => refresh(fetchShop(true)) }));
      }
      cards.append(card);
    }
    listBox.replaceChildren(cards);
    renderPager(matches.length, pages, start);
    countPill.textContent = `${totals?.items ?? total} 件商品 · ${totals?.posts ?? posts.length} 家商店`;
    emptyEl.hidden = items.length === 0 || total > 0;
    noMatchEl.hidden = total === 0 || matches.length > 0;
  }

  prevPage.addEventListener("click", () => changePage(page - 1));
  nextPage.addEventListener("click", () => changePage(page + 1));
  searchInput.addEventListener("input", () => {
    page = 1;
    render();
  });

  let refreshId = 0;
  async function refresh(request = fetchShop()) {
    const id = ++refreshId;
    try {
      const data = await request;
      if (id !== refreshId) return;
      countdown.sync(data.now, data.resetAt);
      syncSeedPeriod();
      if (id !== refreshId) return;
      // 换了周期：昨天的商店已不可见，清空编辑器
      if (period && period !== data.period) clearSelection();
      period = data.period;
      posts = data.posts;
      totals = data.totals;
      render();
      loadError.hidden = true;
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
    const itemIds = [...chips.keys()];
    if (!itemIds.length) {
      toast("先添加至少一件商品");
      return;
    }
    busy = true;
    publishButton.disabled = true;
    try {
      await request<{ post: ShopPost }>("/api/market/shop", {
        method: "POST",
        body: JSON.stringify({ profile: who, items: itemIds.map((itemId) => ({ itemId })) }),
      });
      writeProfile(who);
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

  renderTabs();
  countdown.onReset = () => {
    syncSeedPeriod();
    clearSelection();
    posts = [];
    totals = undefined;
    page = 1;
    render();
    void refresh();
  };
  await refresh(initialPosts);
}
