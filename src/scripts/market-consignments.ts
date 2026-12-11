import { shopPeriod } from "../../functions/_lib/period";
import { catalogPageNumbers } from "../lib/catalog-page";
import { DEFAULT_CONSIGNMENT_CATEGORY as FIRST_CATEGORY, CONSIGNMENT_CARDS_PER_PAGE as PAGE_SIZE, canPublishConsignment, consignmentCatalog, extractXianyuUrl, getConsignmentItem, validateConsignment, type ConsignmentInput, type ConsignmentItem } from "../lib/consignment";
import { consignmentRangeText, consignmentTitle, createConsignmentEditor } from "./consignment-editor";
import {
  ApiError,
  MARKET_MISSING,
  consignmentGroupKey,
  copyMarketText,
  createCombobox,
  createMarketCard,
  createMarketCountdown,
  createMarketRow,
  displayNick,
  el,
  fetchConsignments,
  fetchConsignmentQuotes,
  initDialog,
  initProfile,
  onMarketSnapshot,
  priceFragment,
  readProfile,
  request,
  requestMarketSnapshot,
  toast,
  writeMarketSnapshot,
  writeProfile,
  type ConsignmentGroup,
  type ConsignmentListing as Listing,
  type ConsignmentQuotePage,
} from "./market-shared";
import { initMarketAccountPicker, sameMarketOwner } from "./market-personal";
import { nameSearchQuery } from "./search-query";

type OwnedListing = Listing & { editToken: string };
type Feed = Awaited<ReturnType<typeof fetchConsignments>>;
type ListingGroup = ConsignmentGroup & { item: ConsignmentItem; key: string };

const API = "/api/market/consignments";
const STORAGE = "planet:market:consignments:owned";
const BATCH_LIMIT = 30;
const TRAITS = [
  { value: "min", label: "MIN" },
  { value: "max", label: "MAX" },
  { value: "shiny", label: "焕彩" },
] as const;
type Trait = (typeof TRAITS)[number]["value"];
type ListingAction = "售罄" | "下架";

function categoryLabel(category: string) {
  return category === "Diy素材" ? "其他" : category;
}

function hasTrait(entry: Pick<ConsignmentInput, "sizeTag" | "shiny">, trait: Trait) {
  return trait === "shiny" ? entry.shiny : entry.sizeTag === trait;
}

const root = document.querySelector<HTMLElement>('[data-market-page="consignments"]');
if (root) boot(root);

function variantText(item: ConsignmentItem, entry: ConsignmentInput) {
  if (item.kind !== "creature") return "";
  const size = entry.size == null ? "" : `${entry.size} ${item.size?.unit ?? ""}`.trim();
  return [entry.stars && `${entry.stars} 星`, size, entry.sizeTag?.toUpperCase(), entry.shiny && "焕彩"].filter(Boolean).join(" · ");
}

function listingText(item: ConsignmentItem, entry: ConsignmentInput) {
  const quantity = consignmentRangeText(entry.quantityMin, entry.quantityMax);
  const price = consignmentRangeText(entry.priceMin, entry.priceMax);
  return [`${quantity} 个 · ${price} 碎钱/个`, variantText(item, entry)].filter(Boolean).join(" · ");
}

function consignmentTraits(entry: Pick<ConsignmentInput, "sizeTag" | "shiny">) {
  const tags = el("span", "market-consignment-variant-tags");
  for (const { value, label } of TRAITS) {
    if (!hasTrait(entry, value)) continue;
    const color = value === "shiny" ? "is-prismatic" : "tag-gold";
    tags.append(el("span", `tag tag-xs market-consignment-variant-tag ${color}`, label));
  }
  return tags.childElementCount ? tags : undefined;
}

function xianyuDetails(entry: ConsignmentInput) {
  const url = entry.xianyuUrl && extractXianyuUrl(entry.xianyuUrl);
  const price = entry.xianyuPrice;
  if (url && typeof price === "number" && Number.isInteger(price) && price >= 1 && price <= 999) return { url, price };
}

function xianyuCopyButton(entry: ConsignmentInput) {
  const details = xianyuDetails(entry);
  if (!details) return;
  const { url, price } = details;
  const button = el("button", "tag tag-xs tag-purple market-copy market-identity", `¥${price}`);
  button.type = "button";
  button.title = `复制闲鱼链接，${price} 元`;
  button.setAttribute("aria-label", button.title);
  button.addEventListener("click", () => void copyMarketText(url, "已复制闲鱼链接", "请手动复制闲鱼链接"));
  return button;
}

function createConsignmentRow(listing: Listing, creature: boolean, personal = false) {
  const { entry } = listing;
  const row = createMarketRow({ post: listing, showMissingNick: true, showPublisher: !personal });
  const quantity = el("span", undefined, consignmentRangeText(entry.quantityMin, entry.quantityMax));
  const price = el("span", "market-price");
  price.append(priceFragment(null, consignmentRangeText(entry.priceMin, entry.priceMax), false)!);
  row.prepend(quantity, price);
  row.append(xianyuCopyButton(entry) ?? el("span", "market-list-placeholder", MARKET_MISSING));
  if (creature || personal) {
    const stars = creature && entry.stars != null ? `${entry.stars} 星` : MARKET_MISSING;
    const size = creature && entry.size != null ? String(entry.size) : MARKET_MISSING;
    row.prepend(el("span", "market-consignment-measure", stars), el("span", "market-consignment-measure", size));
  }
  return row;
}

function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : "操作失败，请稍后重试";
}

function showStatus(target: HTMLElement, message = "") {
  target.textContent = message;
  target.hidden = !message;
}

function localListings() {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE) ?? "[]");
    if (Array.isArray(saved)) return saved.filter((listing) => listing?.entry && typeof listing.editToken === "string") as OwnedListing[];
  } catch {
    // 此时仍可操作本页保存的发布记录。
  }
  return [];
}

function boot(root: HTMLElement) {
  const initialFeed = requestMarketSnapshot("consignments");
  const dialog = root.querySelector<HTMLDialogElement>("[data-consignment-dialog]")!;
  const personal = root.querySelector<HTMLDialogElement>("[data-consignment-personal]")!;
  const openButton = root.querySelector<HTMLButtonElement>("[data-open-consignment]")!;
  const personalButton = root.querySelector<HTMLButtonElement>("[data-my-consignments]")!;
  const picker = root.querySelector<HTMLElement>("[data-consignment-picker]")!;
  const rows = root.querySelector<HTMLElement>("[data-consignment-rows]")!;
  const submit = root.querySelector<HTMLButtonElement>("[data-submit-consignment]")!;
  const heading = dialog.querySelector<HTMLElement>("#market-dialog-title-consignments")!;
  const profileBox = dialog.querySelector<HTMLElement>("[data-market-profile]")!;
  const editOwner = dialog.querySelector<HTMLElement>("[data-consignment-edit-owner]")!;
  const status = root.querySelector<HTMLElement>("[data-consignment-status]")!;
  const personalRows = root.querySelector<HTMLElement>("[data-consignment-personal-rows]")!;
  const personalList = root.querySelector<HTMLElement>("[data-consignment-personal-list]")!;
  const personalEmpty = root.querySelector<HTMLElement>("[data-consignment-personal-empty]")!;
  const personalStatus = root.querySelector<HTMLElement>("[data-consignment-personal-status]")!;
  const listBox = root.querySelector<HTMLElement>("[data-list]")!;
  const template = root.querySelector<HTMLTemplateElement>("[data-market-card]")!;
  const count = root.querySelector<HTMLElement>("[data-consignment-count]")!;
  const empty = root.querySelector<HTMLElement>("[data-consignment-empty]")!;
  const loadError = root.querySelector<HTMLElement>("[data-consignment-error]")!;
  const noMatch = root.querySelector<HTMLElement>("[data-consignment-no-match]")!;
  const filterPanel = root.querySelector<HTMLElement>("[data-market-filters]")!;
  const searchForm = filterPanel.querySelector<HTMLFormElement>(".filter-search-box")!;
  const search = searchForm.querySelector<HTMLInputElement>("[data-search]")!;
  const clearSearch = searchForm.querySelector<HTMLButtonElement>("[data-clear-search]")!;
  const tabs = filterPanel.querySelector<HTMLElement>("[data-tabs]")!;
  const pager = filterPanel.querySelector<HTMLElement>("[data-market-pager]")!;
  const pageLabel = pager.querySelector<HTMLElement>("[data-page-label]")!;
  const pageNumbers = pager.querySelector<HTMLOListElement>("[data-page-numbers]")!;
  const prevPage = pager.querySelector<HTMLButtonElement>("[data-page-prev]")!;
  const nextPage = pager.querySelector<HTMLButtonElement>("[data-page-next]")!;
  const profile = initProfile(profileBox);
  const countdown = createMarketCountdown(root.querySelector("[data-consignment-countdown]")!, "shop");
  const currentPeriod = () => shopPeriod(countdown.now()).period;
  let feed: Feed | undefined;
  let groups: ListingGroup[] = [];
  let category = FIRST_CATEGORY;
  let submittedQuery = "";
  let page = 1;
  const selectedTraits = new Set<Trait>();
  let editing: OwnedListing | undefined;
  let busy = false;
  let editorPeriod = currentPeriod();
  let requestId = 0;
  let refreshing = false;
  let pageRequest = 0;
  let pageKey: string | undefined;
  const editors = new Set<ReturnType<typeof createConsignmentEditor>>();
  const pendingOwned = new Map<string, OwnedListing | null>();
  const removing = new Set<string>();
  const markingSoldOut = new Set<string>();
  const soldOut = new Set<string>();
  let confirmation: { key: string; action: ListingAction; itemName: string; timer: number } | undefined;

  function readOwned() {
    const period = currentPeriod();
    const records = new Map(localListings().map((listing) => [listing.id, listing]));
    for (const [id, listing] of pendingOwned) {
      if (listing) records.set(id, listing);
      else records.delete(id);
    }
    return [...records.values()].filter((listing) => listing.period === period && getConsignmentItem(listing.entry.itemId));
  }

  function saveOwned(updates: OwnedListing[], removeId?: string) {
    for (const listing of updates) pendingOwned.set(listing.id, listing);
    if (removeId) pendingOwned.set(removeId, null);
    try {
      localStorage.setItem(STORAGE, JSON.stringify(readOwned()));
      pendingOwned.clear();
    } catch {
      // 保留本页的凭据，直到下次能够写入本地存储。
      toast("本地存储不可用，请在关闭页面前管理本次寄售");
    }
    if (personal.open) renderOwned();
  }

  const options = consignmentCatalog.filter(canPublishConsignment).sort((a, b) => a.category.localeCompare(b.category, "zh-CN")).map((item) => ({
    value: item.id,
    label: item.name,
    icon: item.icon,
    qualityRank: item.qualityRank,
    group: categoryLabel(item.category),
    category: item.category,
    keywords: `${categoryLabel(item.category)} ${item.category}`,
  }));
  const categories = [...new Set([FIRST_CATEGORY, ...options.map((option) => option.category)])];
  const categoryButtons = categories.map((value) => {
    const button = el("button", "filter-pill", categoryLabel(value));
    button.type = "button";
    button.addEventListener("click", () => {
      category = value;
      search.value = "";
      submitSearch("");
    });
    tabs.append(button);
    return { value, button };
  });
  const traits = filterPanel.querySelector<HTMLElement>("[data-consignment-traits]")!;
  for (const { value, label } of TRAITS) {
    const button = el("button", "filter-pill", label);
    button.type = "button";
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => {
      const active = !selectedTraits.delete(value);
      if (active) selectedTraits.add(value);
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
      changePage(1);
    });
    traits.append(button);
  }
  function syncClearSearch() {
    clearSearch.hidden = !search.value && !submittedQuery;
  }

  function submitSearch(query: string) {
    submittedQuery = query;
    syncClearSearch();
    changePage(1);
  }

  search.addEventListener("input", syncClearSearch);
  searchForm.addEventListener("submit", () => submitSearch(search.value.trim()));
  clearSearch.addEventListener("click", () => {
    search.value = "";
    submitSearch("");
    search.focus();
  });
  window.addEventListener("pageshow", syncClearSearch);
  syncClearSearch();
  prevPage.addEventListener("click", () => changePage(page - 1, true));
  nextPage.addEventListener("click", () => changePage(page + 1, true));

  const combo = createCombobox({
    label: "选择寄售物品",
    placeholder: "搜索物品名或拼音首字母…",
    nameOnly: true,
    maxResults: options.length,
    items: options.filter((option) => option.category === FIRST_CATEGORY),
    onSelect(id) {
      const item = id == null ? undefined : getConsignmentItem(id);
      if (!item) return;
      combo.set(undefined);
      if (editors.size >= BATCH_LIMIT) {
        toast(`单次最多发布 ${BATCH_LIMIT} 条寄售`);
        return;
      }
      addEditor(item);
      showStatus(status);
    },
  });
  picker.append(combo.root);
  const publishCategories = picker.querySelector<HTMLElement>("[data-consignment-publish-categories]")!;
  const publishCategoryButtons = categories.map((value) => {
    const button = el("button", "filter-pill", categoryLabel(value));
    button.type = "button";
    button.addEventListener("click", () => {
      setPublishCategory(value);
      if (document.activeElement === combo.input) combo.open();
      else combo.input.focus({ preventScroll: true });
    });
    publishCategories.append(button);
    return { value, button };
  });

  function setPublishCategory(category: string) {
    combo.set(undefined);
    combo.setOptions(options.filter((option) => option.category === category));
    for (const { value, button } of publishCategoryButtons) {
      button.classList.toggle("active", value === category);
      button.setAttribute("aria-pressed", String(value === category));
    }
  }

  function addEditor(item: ConsignmentItem, previous?: ConsignmentInput) {
    const editor = createConsignmentEditor(item, previous, previous ? undefined : () => {
      editor.row.remove();
      editors.delete(editor);
      combo.input.focus();
    });
    editors.add(editor);
    rows.append(editor.row);
  }

  function configureEditor(listing?: OwnedListing) {
    editing = listing;
    editorPeriod = listing?.period ?? currentPeriod();
    rows.replaceChildren();
    editors.clear();
    setPublishCategory(FIRST_CATEGORY);
    showStatus(status);
    profileBox.hidden = Boolean(listing);
    picker.hidden = Boolean(listing);
    showStatus(editOwner, listing ? `发布人 ${displayNick(listing.profile)}` : "");
    heading.textContent = listing ? "修改寄售" : "发布寄售";
    submit.textContent = listing ? "保存修改" : "发布寄售";
    if (listing) {
      const item = getConsignmentItem(listing.entry.itemId);
      if (item) addEditor(item, listing.entry);
    } else {
      profile.fill(readProfile());
      profile.refreshHistory();
    }
  }

  const publishDialog = initDialog({
    dialog,
    openButton,
    onOpen: () => configureEditor(),
    onClosed: () => { combo.set(undefined); },
  });
  const accounts = initMarketAccountPicker(personal, renderOwned);
  const personalDialog = initDialog({
    dialog: personal,
    openButton: personalButton,
    onOpen: prepareOwnedDialog,
    onClosed: () => {
      accounts.close();
      if (confirmation?.action === "下架") clearConfirmation();
    },
  });
  openButton.hidden = false;
  personalButton.hidden = false;

  function prepareOwnedDialog() {
    showStatus(personalStatus);
    renderOwned();
  }

  function renderOwned() {
    const owned = readOwned();
    const selection = accounts.get(owned.map((listing) => listing.profile));
    accounts.render(selection);
    const listings = owned.filter((listing) => sameMarketOwner(listing.profile, selection.profile))
      .sort((a, b) => b.updatedAt - a.updatedAt);
    personalList.hidden = listings.length === 0;
    personalEmpty.hidden = listings.length > 0;
    personalRows.replaceChildren(...listings.map((listing) => {
      const item = getConsignmentItem(listing.entry.itemId)!;
      const row = createConsignmentRow(listing, item.kind === "creature", true);
      const traits = consignmentTraits(listing.entry) ?? el("span", "market-list-placeholder", MARKET_MISSING);
      row.prepend(consignmentTitle(item), traits);
      const actions = el("div", "market-consignment-personal-actions");
      const edit = el("button", "tag tag-xs tag-blue market-copy market-identity", "修改");
      const remove = createConfirmationButton(listing.id, item.name, "下架", removing.has(listing.id), () => removeListing(listing));
      edit.type = "button";
      edit.disabled = removing.has(listing.id);
      edit.setAttribute("aria-label", `修改 ${item.name} 的寄售`);
      edit.addEventListener("click", () => {
        personalDialog.close();
        configureEditor(listing);
        dialog.showModal();
      });
      if (canPublishConsignment(item)) actions.append(edit);
      actions.append(remove);
      row.append(actions);
      row.setAttribute("role", "row");
      for (const node of [...row.children]) {
        const cell = el("div", "market-consignment-personal-cell");
        cell.setAttribute("role", "cell");
        node.replaceWith(cell);
        cell.append(node);
      }
      return row;
    }));
  }

  async function removeListing(listing: OwnedListing) {
    if (removing.has(listing.id)) return;
    removing.add(listing.id);
    showStatus(personalStatus);
    renderOwned();
    try {
      await request(`${API}/${encodeURIComponent(listing.id)}`, {
        method: "DELETE",
        body: JSON.stringify({ profile: listing.profile, editToken: listing.editToken, period: listing.period }),
      });
      saveOwned([], listing.id);
      toast("寄售信息已下架");
      await refresh(fetchConsignments());
    } catch (error) {
      showStatus(personalStatus, errorMessage(error));
      if (error instanceof ApiError && error.code === "PERIOD_CHANGED") await refresh(fetchConsignments());
    } finally {
      removing.delete(listing.id);
      if (personal.open) renderOwned();
    }
  }

  submit.addEventListener("click", async () => {
    if (busy) return;
    const owner = editing?.profile ?? profile.validate();
    if (!owner) return;
    if (!editors.size) {
      showStatus(status, "请先选择寄售物品");
      combo.input.focus();
      return;
    }
    const entries: ConsignmentInput[] = [];
    for (const editor of editors) {
      const draft = editor.read();
      if (!draft) return;
      const result = validateConsignment(draft);
      if (!result.ok) {
        showStatus(status, result.error);
        return;
      }
      entries.push(result.value);
    }
    showStatus(status);
    busy = true;
    submit.disabled = openButton.disabled = personalButton.disabled = true;
    const listing = editing;
    try {
      if (listing) {
        const data = await request<{ listing: Listing }>(`${API}/${encodeURIComponent(listing.id)}`, {
          method: "PATCH",
          body: JSON.stringify({ profile: owner, entry: entries[0], editToken: listing.editToken, period: editorPeriod }),
        });
        saveOwned([{ ...data.listing, editToken: listing.editToken }]);
      } else {
        const data = await request<{ listings: OwnedListing[] }>(API, {
          method: "POST",
          body: JSON.stringify({ profile: owner, entries, period: editorPeriod }),
        });
        writeProfile(owner);
        saveOwned(data.listings);
      }
      const returnToOwned = listing && dialog.open;
      publishDialog.close();
      if (returnToOwned && !personal.open) {
        prepareOwnedDialog();
        personal.showModal();
      }
      toast(listing ? "寄售信息已更新" : "寄售信息已发布");
      await refresh(fetchConsignments());
    } catch (error) {
      if (error instanceof ApiError && (error.field === "nick" || error.field === "starCode" || error.field === "uid") && !listing) {
        profile.showError(error.message, error.field);
      } else {
        showStatus(status, errorMessage(error));
      }
      if (error instanceof ApiError && error.code === "PERIOD_CHANGED") {
        await refresh(fetchConsignments());
        if (!listing) editorPeriod = currentPeriod();
      }
    } finally {
      busy = false;
      submit.disabled = openButton.disabled = personalButton.disabled = false;
    }
  });

  function confirmationKey(action: ListingAction, id: string) {
    return `${action}:${id}`;
  }

  function confirmationButton(key: string) {
    return root.querySelector<HTMLButtonElement>(`[data-listing-confirm-key="${CSS.escape(key)}"]`);
  }

  function showConfirmation(button: HTMLButtonElement, action: ListingAction, itemName: string, confirming: boolean) {
    button.textContent = confirming ? "确认" : action;
    button.toggleAttribute("data-listing-confirming", confirming);
    const label = action === "售罄" ? `标记 ${itemName} 的这条寄售为售罄` : `下架 ${itemName} 的寄售`;
    button.setAttribute("aria-label", confirming ? `确认${label}` : label);
  }

  function clearConfirmation() {
    if (!confirmation) return;
    const { key, action, itemName, timer } = confirmation;
    window.clearTimeout(timer);
    confirmation = undefined;
    const button = confirmationButton(key);
    if (button) showConfirmation(button, action, itemName, false);
  }

  function createConfirmationButton(id: string, itemName: string, action: ListingAction, disabled: boolean, submit: (button: HTMLButtonElement) => Promise<void>) {
    const button = el("button", "tag tag-xs tag-red market-copy market-identity market-listing-confirm");
    const key = confirmationKey(action, id);
    button.type = "button";
    button.dataset.listingConfirmKey = key;
    button.disabled = disabled;
    showConfirmation(button, action, itemName, confirmation?.key === key);
    button.addEventListener("click", () => {
      if (confirmation?.key === key) {
        clearConfirmation();
        void submit(button);
        return;
      }
      clearConfirmation();
      confirmation = { key, action, itemName, timer: window.setTimeout(clearConfirmation, 4_000) };
      showConfirmation(button, action, itemName, true);
    });
    return button;
  }

  async function markSoldOut(listing: Listing, button: HTMLButtonElement) {
    if (markingSoldOut.has(listing.id) || soldOut.has(listing.id)) return;
    markingSoldOut.add(listing.id);
    button.disabled = true;
    try {
      await request(`${API}/${encodeURIComponent(listing.id)}/sold-out`, {
        method: "POST",
        body: JSON.stringify({ period: listing.period }),
      });
      if (listing.period === currentPeriod()) soldOut.add(listing.id);
      if (readOwned().some((owned) => owned.id === listing.id)) saveOwned([], listing.id);
      if (feed?.period === listing.period) void refresh(fetchConsignments());
      toast("已标记为售罄");
      return true;
    } catch (error) {
      toast(errorMessage(error));
      if (error instanceof ApiError && error.code === "PERIOD_CHANGED") void refresh(fetchConsignments());
    } finally {
      markingSoldOut.delete(listing.id);
      const activeButton = confirmationButton(confirmationKey("售罄", listing.id));
      if (activeButton) activeButton.disabled = false;
    }
  }

  function applyFeed(data: Feed) {
    if (!Array.isArray(data.groups) || Date.parse(data.resetAt) <= countdown.now() ||
        (feed && Date.parse(data.now) <= Date.parse(feed.now))) return;
    groups = data.groups.flatMap((group) => {
      const item = getConsignmentItem(group.itemId);
      return item && canPublishConsignment(item) ? [{ ...group, item, key: consignmentGroupKey(group) }] : [];
    });
    feed = data;
    const itemCount = new Set(groups.map(({ itemId }) => itemId)).size;
    const total = groups.reduce((sum, group) => sum + group.count, 0);
    count.textContent = `${itemCount} 种物品 · ${total} 条寄售`;
    pageKey = undefined;
    render(data.preview);
    if (personal.open) renderOwned();
  }

  function changePage(number: number, focus = false) {
    page = number;
    render();
    if (focus) pageNumbers.querySelector<HTMLButtonElement>('[aria-current="page"]')?.focus({ preventScroll: true });
  }

  function renderPager(size: number, pages: number, start: number) {
    pager.hidden = size === 0;
    prevPage.disabled = page <= 1;
    nextPage.disabled = page >= pages;
    pageNumbers.replaceChildren();
    if (!size) return;
    pageLabel.textContent = `${start + 1}–${Math.min(start + PAGE_SIZE, size)} / ${size} 张 · 第 ${page}/${pages} 页`;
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
      button.addEventListener("click", () => changePage(number, true));
      const item = el("li");
      item.append(button);
      pageNumbers.append(item);
      previous = number;
    }
  }

  function render(preview?: ConsignmentQuotePage[]) {
    for (const { value, button } of categoryButtons) {
      const active = !submittedQuery && category === value;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    }
    const { matches: matchesQuery } = nameSearchQuery(submittedQuery);
    const matches = groups.filter((group) => (submittedQuery || group.item.category === category)
      && matchesQuery(group.item.name)
      && (!selectedTraits.size || [...selectedTraits].some((trait) => hasTrait(group, trait))));
    const pages = Math.ceil(matches.length / PAGE_SIZE);
    page = Math.max(1, Math.min(page, pages));
    const start = (page - 1) * PAGE_SIZE;
    const visible = matches.slice(start, start + PAGE_SIZE);
    renderPager(matches.length, pages, start);
    empty.hidden = !feed || groups.length > 0;
    noMatch.hidden = !feed || groups.length === 0 || matches.length > 0;

    const key = `${feed?.period ?? ""}/${visible.map((group) => group.key).join(",")}`;
    if (pageKey === key) return;
    pageKey = key;
    const version = ++pageRequest;
    if (!feed || !visible.length) {
      listBox.replaceChildren();
      return;
    }
    const period = feed.period;
    const initial = new Map(preview?.map((group) => [group.key, group]));
    if (visible.every((group) => initial.has(group.key))) {
      displayPage(visible, initial, period, key);
      return;
    }
    if (!listBox.childElementCount || listBox.dataset.pageKey !== key) {
      const message = el("p", "detail-text", "正在加载寄售报价…");
      message.setAttribute("role", "status");
      listBox.replaceChildren(message);
    }
    void loadPage(visible, period, version, key);
  }

  async function loadPage(visible: ListingGroup[], period: string, version: number, key: string) {
    try {
      const result = await fetchConsignmentQuotes(period, visible.map((group) => group.key));
      if (version !== pageRequest || result.period !== feed?.period) return;
      const quotes = new Map(result.groups.map((group) => [group.key, group]));
      displayPage(visible, quotes, period, key);
    } catch (error) {
      if (version !== pageRequest) return;
      if (error instanceof ApiError && error.code === "PERIOD_CHANGED") {
        void refresh(fetchConsignments());
        return;
      }
      const retry = el("button", "btn-storybook", "重试加载报价");
      retry.type = "button";
      retry.addEventListener("click", () => {
        retry.remove();
        pageKey = undefined;
        render();
      }, { once: true });
      if (listBox.dataset.pageKey !== key || !listBox.querySelector("article")) listBox.replaceChildren(retry);
      else listBox.append(retry);
    }
  }

  function displayPage(visible: ListingGroup[], quotes: Map<string, ConsignmentQuotePage>, period: string, key: string) {
    listBox.replaceChildren(...visible.map((group) => createListingCard(group, quotes.get(group.key), period)));
    listBox.dataset.pageKey = key;
  }

  function createListingCard(group: ListingGroup, initial: ConsignmentQuotePage | undefined, period: string) {
    const { item } = group;
    let cursor = initial?.nextCursor ?? null;
    const ranked: { post: Listing; entry: Record<string, never> }[] = [];
    const { card, list } = createMarketCard(template, item, ranked, undefined, ({ post }, index) => {
      const entry = ranked[index].post.entry;
      const external = xianyuDetails(entry);
      const { profile } = post;
      return [listingText(item, entry), profile.nick || MARKET_MISSING, profile.starCode || MARKET_MISSING,
        profile.uid || MARKET_MISSING, external ? `¥${external.price} ${external.url}` : MARKET_MISSING].join("  ");
    });
    if (item.kind === "creature") card.dataset.consignmentCreature = "";
    const tags = consignmentTraits(group);
    const summary = el("span", "market-consignment-card-count", `共 ${group.count} 条`);
    card.querySelector(".card-title")!.after(...(tags ? [tags, summary] : [summary]));
    const viewport = card.querySelector<HTMLElement>(".market-list-viewport")!;
    viewport.tabIndex = 0;
    viewport.setAttribute("role", "region");
    viewport.setAttribute("aria-label", `${item.name}${tags?.textContent ?? ""}的寄售信息`);
    const more = el("button", "btn-storybook market-consignment-more", "加载更多报价");
    more.type = "button";
    more.dataset.consignmentMore = "";
    viewport.append(more);
    more.hidden = !cursor;
    let failed = false;
    const loadedIds = new Set<string>();
    let starLength = 8;
    let uidLength = 9;

    function appendQuotes(listings: Listing[]) {
      const rows = document.createDocumentFragment();
      for (const listing of listings) {
        if (soldOut.has(listing.id) || loadedIds.has(listing.id)) continue;
        loadedIds.add(listing.id);
        ranked.push({ post: listing, entry: {} });
        starLength = Math.max(starLength, listing.profile.starCode.length);
        uidLength = Math.max(uidLength, listing.profile.uid.length);
        const row = createConsignmentRow(listing, item.kind === "creature");
        row.append(createConfirmationButton(listing.id, item.name, "售罄", markingSoldOut.has(listing.id),
          async (button) => {
            if (!await markSoldOut(listing, button)) return;
            const index = ranked.findIndex(({ post }) => post.id === listing.id);
            if (index !== -1) ranked.splice(index, 1);
            row.remove();
            group.count = Math.max(0, group.count - 1);
            summary.textContent = `共 ${group.count} 条`;
          }));
        rows.append(row);
      }
      list.append(rows);
      if (starLength > 8) card.style.setProperty("--market-list-star-width", `${starLength * 7 + 14}px`);
      if (uidLength > 9) card.style.setProperty("--market-list-uid-width", `${Math.max(82, uidLength * 7 + 14)}px`);
    }

    async function loadMore() {
      if (!cursor || more.getAttribute("aria-busy") === "true") return;
      more.setAttribute("aria-busy", "true");
      more.textContent = "加载中…";
      failed = false;
      try {
        const result = await fetchConsignmentQuotes(period, [group.key], cursor);
        if (result.period !== feed?.period || !card.isConnected) return;
        const next = result.groups[0];
        if (next) appendQuotes(next.listings);
        cursor = next?.nextCursor ?? null;
        if (!cursor && document.activeElement === more) viewport.focus({ preventScroll: true });
        more.hidden = !cursor;
      } catch (error) {
        failed = true;
        if (error instanceof ApiError && error.code === "PERIOD_CHANGED") void refresh(fetchConsignments());
      } finally {
        more.removeAttribute("aria-busy");
        more.textContent = failed ? "重试加载报价" : "加载更多报价";
      }
    }

    more.addEventListener("click", () => void loadMore());
    viewport.addEventListener("scroll", () => {
      if (!failed && viewport.scrollTop > 0 && viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop <= 8) {
        void loadMore();
      }
    }, { passive: true });
    appendQuotes(initial?.listings ?? []);
    if (!ranked.length && !cursor) list.append(el("li", "market-list-row", "暂无有效报价"));
    return card;
  }

  async function refresh(pending = requestMarketSnapshot("consignments")) {
    const id = ++requestId;
    refreshing = true;
    try {
      const data = await pending;
      if (id !== requestId) return;
      loadError.hidden = true;
      if (feed && Date.parse(data.now) <= Date.parse(feed.now)) return;
      countdown.sync(data.now, data.resetAt);
      if (id !== requestId) return;
      applyFeed(data);
      if (feed) writeMarketSnapshot("consignments", feed);
    } catch (error) {
      if (id !== requestId) return;
      if (!feed) count.textContent = "加载失败";
      showStatus(loadError, errorMessage(error));
    } finally {
      if (id === requestId) refreshing = false;
    }
  }

  countdown.onReset = () => {
    feed = undefined;
    groups = [];
    soldOut.clear();
    clearConfirmation();
    count.textContent = "加载中…";
    render();
    if (personal.open) renderOwned();
    void refresh(fetchConsignments());
  };
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !refreshing) void refresh(); });
  window.addEventListener("storage", (event) => { if (event.key === STORAGE && personal.open) renderOwned(); });
  onMarketSnapshot("consignments", applyFeed);
  render();
  void refresh(initialFeed);
}
