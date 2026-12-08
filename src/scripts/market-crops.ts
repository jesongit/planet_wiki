// 今日菜价 /mutual/crops/ ：行式编辑器 + 按作物分组的报价清单。规格见 docs/mutual-market-plan.md §3、§4。
import { cropPeriod } from "../../functions/_lib/period";
import { initPersonalMarket } from "./market-personal";
import { openShareImage } from "./share-image";
import { searchQuery } from "./search-query";
import {
  LIMITS,
  MARKET_MISSING,
  PUBLIC_LIST_LIMITS,
  ApiError,
  createCombobox,
  createMarketCard,
  createMarketCountdown,
  createMarketRow,
  el,
  fetchCrops,
  marketShareLine,
  iconUrl,
  identityKey,
  initDialog,
  initProfile,
  loadCatalog,
  onMarketSnapshot,
  publish,
  priceFragment,
  readMarketSnapshot,
  readProfile,
  requestMarketSnapshot,
  toast,
  writeMarketSnapshot,
  writeProfile,
  type CropPost,
  type MarketCatalog,
  type MarketResponse,
  type MarketTotals,
} from "./market-shared";

type Crop = MarketCatalog["crops"]["crops"][number];
type Entry = CropPost["entries"][number];
type Quote = { post: CropPost; entry: Entry };

const root = document.querySelector<HTMLElement>('[data-market-page="crops"]');
if (root) void boot();

async function boot() {
  // 发布入口在页头，发布表单在 <dialog> 弹窗里；列表始终可见，不依赖 data-market-ui
  const openButton = root!.querySelector<HTMLButtonElement>("[data-open-publish]")!;
  const dialog = root!.querySelector<HTMLDialogElement>("[data-market-dialog]");
  const rowsBox = root!.querySelector<HTMLElement>("[data-rows]")!;
  const cropSearch = root!.querySelector<HTMLElement>("[data-crop-search]")!;
  const publishButton = root!.querySelector<HTMLButtonElement>("[data-publish]")!;
  const publishStatus = root!.querySelector<HTMLElement>("[data-publish-status]")!;
  const listBox = root!.querySelector<HTMLElement>("[data-list]")!;
  const cardTemplate = root!.querySelector<HTMLTemplateElement>("[data-market-card]")!;
  const searchInput = root!.querySelector<HTMLInputElement>("[data-search]")!;
  const filterCount = root!.querySelector<HTMLOutputElement>("[data-filter-count]")!;
  const catalogError = root!.querySelector<HTMLElement>("[data-catalog-error]")!;
  const emptyEl = root!.querySelector<HTMLElement>("[data-empty]")!;
  const noMatchEl = root!.querySelector<HTMLElement>("[data-no-match]")!;
  const loadError = root!.querySelector<HTMLElement>("[data-load-error]")!;
  const countdownEl = root!.querySelector<HTMLElement>("[data-countdown]")!;
  const countPill = root!.querySelector<HTMLElement>("[data-count-pill]")!;
  let rankedCrops: { crop: Crop; ranked: Quote[] }[] = [];
  root!.querySelector("[data-share-all]")!.addEventListener("click", () => {
    if (!rankedCrops.length) {
      toast("本时段还没有可以分享的报价");
      return;
    }
    const content = root!.cloneNode(false) as HTMLElement;
    const heading = root!.querySelector(".market-hero .section-title-group")!.cloneNode(true) as HTMLElement;
    heading.querySelector("[data-count-pill]")!.textContent = "各作物最高报价";
    heading.classList.add("share-image-market-heading");
    const list = el("section", "market-listing market-listing-crops share-image-crop-list");
    const body = el("div", "market-list-body");
    const columns = el("div", "market-list-head");
    columns.append(...["作物", "价格", "昵称", "星空码", "UID"].map((label) => el("span", undefined, label)));
    const rows = el("ul", "market-list-rows");
    for (const { crop, ranked: [highest] } of rankedCrops) {
      const row = createMarketRow({ post: highest.post, price: highest.entry.price });
      row.prepend(cropName(crop));
      rows.append(row);
    }
    body.append(columns, rows);
    list.append(heading, body);
    content.append(list);
    void openShareImage({
      title: "今日菜价",
      content,
      lines: rankedCrops.map(({ crop, ranked }) => `${crop.name}  ${marketShareLine(ranked[0])}`),
    });
  });
  const countdown = createMarketCountdown(countdownEl, "crops");
  const personalDialog = root!.querySelector<HTMLDialogElement>("[data-my-crops-dialog]")!;
  const personalQuotes = personalDialog.querySelector<HTMLElement>("[data-my-crop-quotes]")!;
  const myCrops = initPersonalMarket<{ itemId: number; updatedAt: number; name: string; icon: string | null; price: number }>({
    dialog: personalDialog,
    button: root!.querySelector<HTMLButtonElement>("[data-open-my-crops]")!,
    shareTitle: "我的菜价",
    storageKey: "planet:market:crops:my-quotes",
    currentPeriod: () => cropPeriod(countdown.now()).period,
    renderItems(items) {
      if (!items.length) {
        personalQuotes.textContent = MARKET_MISSING;
        return;
      }
      personalQuotes.replaceChildren(...items.map((item) => {
        const row = el("div", "market-crop-row");
        row.append(cropName(item), priceFragment(item.price)!);
        return row;
      }));
    },
    shareLines(items) {
      return items.length ? items.map(({ name, price }) => `${name}  ${price.toLocaleString("zh-CN")}`) : [MARKET_MISSING];
    },
  });
  countdown.onReset = myCrops.syncPeriod;
  const catalogRequest = loadCatalog(document.body.dataset.marketCatalogVersion!);
  const initialPosts = requestMarketSnapshot("crops");
  // 目录加载期间也接住请求失败，refresh 会显示原来的错误。
  void initialPosts.catch(() => {});

  let catalog: MarketCatalog;
  try {
    catalog = await catalogRequest;
  } catch {
    catalogError.hidden = false;
    return;
  }

  // 只渲染目录返回的作物，不自行补全
  const crops = catalog.crops.crops;
  catalogError.hidden = crops.length > 0;
  const cropById = new Map<number, Crop>(crops.map((crop) => [crop.cropId, crop] as const));
  const profile = initProfile(root!.querySelector("[data-market-profile]"), () => syncPublishState());
  const saved = readProfile();
  if (saved.nick || saved.starCode || saved.uid) profile.fill(saved);

  const rows = new Map<number, { crop: Crop; price: HTMLInputElement }>();
  const cropOptions = crops.map(({ cropId, name, icon }) => ({ value: cropId, label: name, icon }));
  const combo = createCombobox({
    label: "搜索并选择作物",
    placeholder: "作物名、ID 或拼音首字母…",
    items: cropOptions,
    onSelect: (cropId) => {
      const crop = cropId === undefined ? undefined : cropById.get(cropId);
      if (!crop || rows.has(crop.cropId)) return;
      combo.set(undefined);
      if (rows.size >= LIMITS.cropEntries) {
        toast(`单次最多提交 ${LIMITS.cropEntries} 条报价`);
        return;
      }
      addRow(crop).focus();
      syncComboOptions();
    },
  });
  cropSearch.append(combo.root);

  function syncComboOptions() {
    combo.setOptions(cropOptions.filter(({ value }) => !rows.has(value)));
  }

  const rangeOf = (crop: Crop) => ({
    min: crop.priceMin ?? catalog.crops.priceMin,
    max: crop.priceMax ?? catalog.crops.priceMax,
  });

  function cropName(crop: Pick<Crop, "name" | "icon">) {
    const name = el("span", "market-crop-name");
    const url = iconUrl(crop.icon);
    if (url) {
      const icon = el("img", "market-icon");
      icon.src = url;
      icon.alt = "";
      name.append(icon);
    }
    name.append(el("span", undefined, crop.name));
    return name;
  }

  function addRow(crop: Crop, currentPrice?: number) {
    const row = el("div", "market-crop-row");
    row.dataset.cropId = String(crop.cropId);
    const name = cropName(crop);
    // 价格：文本框 + 数字键盘，只留得下数字（键入、粘贴、拖入的非数字一律剔除）
    const price = el("input", "market-input market-price-input");
    price.type = "text";
    price.inputMode = "numeric";
    price.pattern = "\\d*";
    price.autocomplete = "off";
    const { min, max } = rangeOf(crop);
    const range = `${min}–${max}`;
    price.placeholder = range;
    price.title = `收购价范围 ${range}`;
    price.setAttribute("aria-label", `${crop.name}的收购价`);
    price.value = currentPrice === undefined ? "" : String(currentPrice);
    const digitsOnly = () => {
      const digits = price.value.replace(/\D/g, "");
      if (digits !== price.value) price.value = digits;
    };
    price.addEventListener("input", digitsOnly);
    price.addEventListener("paste", () => requestAnimationFrame(digitsOnly));
    price.addEventListener("drop", () => requestAnimationFrame(digitsOnly));
    const remove = el("button", "icon-btn", "✕");
    remove.type = "button";
    remove.setAttribute("aria-label", `移除 ${crop.name}`);
    remove.title = "移除";
    remove.addEventListener("click", () => {
      row.remove();
      rows.delete(crop.cropId);
      syncComboOptions();
    });
    const ref = el("span", "market-price-ref");
    ref.append(document.createTextNode("参考区间 "), priceFragment(null, range)!);
    row.append(name, price, remove, ref);
    rowsBox.append(row);
    rows.set(crop.cropId, { crop, price });
    return price;
  }

  function clearSelection() {
    rowsBox.replaceChildren();
    rows.clear();
    combo.set(undefined);
    syncComboOptions();
  }

  // ---------- 状态 ----------
  let posts: CropPost[] | undefined;
  let totals: MarketTotals | undefined;
  let busy = false;

  const myIdentity = () => identityKey(profile.get());
  const mine = (post: CropPost) => identityKey(post.profile) === myIdentity();

  function syncPublishState() {
    const hasMine = posts?.some(mine);
    const label = hasMine ? "更新我的菜价" : "发布菜价";
    // 页头入口按钮跟着变；弹窗里的主按钮在提交过程中保持「发布中…」
    openButton.textContent = label;
    if (!busy) publishButton.textContent = label;
    publishStatus.textContent = hasMine ? "你已报过本时段的菜价，可以继续补报别的作物，或修改自己的报价后点「更新」。" : "";
  }

  // ---------- 发布弹窗 ----------
  openButton.hidden = false;
  const marketDialog = initDialog({
    dialog,
    openButton,
    onOpen: () => {
      profile.refreshHistory();
      clearSelection();
      const myPost = posts?.find(mine);
      for (const { cropId, price } of myPost?.entries ?? []) {
        const crop = cropById.get(cropId);
        if (crop && !rows.has(cropId)) addRow(crop, price);
      }
      syncComboOptions();
    },
    onClosed: clearSelection,
  });

  // ---------- 渲染 ----------
  function rankCrops(records: CropPost[]) {
    const groups = new Map<number, Quote[]>();
    for (const post of records) {
      for (const entry of post.entries) {
        let quotes = groups.get(entry.cropId);
        if (!quotes) groups.set(entry.cropId, quotes = []);
        quotes.push({ post, entry });
      }
    }
    return crops.flatMap((crop) => {
      const quotes = groups.get(crop.cropId);
      if (!quotes) return [];
      quotes.sort((a, b) => b.entry.price - a.entry.price || b.entry.updatedAt - a.entry.updatedAt);
      return [{ crop, ranked: quotes.slice(0, PUBLIC_LIST_LIMITS.crops) }];
    });
  }

  function render() {
    if (!posts) return;
    const { text: term, matches } = searchQuery(searchInput.value);
    const cards = document.createDocumentFragment();
    const total = rankedCrops.length;
    for (const { crop, ranked } of rankedCrops) {
      if (term && !matches(crop.name, "", crop.cropId)
        && !ranked.some(({ post }) => matches(post.profile.nick, "", [post.id, post.profile.uid, post.profile.starCode].join(" ")))) continue;

      const { card, list } = createMarketCard(cardTemplate, crop, ranked);
      for (const { post, entry } of ranked) {
        list.append(createMarketRow({ post, price: entry.price }));
      }
      cards.append(card);
    }
    listBox.replaceChildren(cards);
    filterCount.textContent = `共 ${listBox.childElementCount} / ${total}`;
    filterCount.hidden = false;
    countPill.textContent = `${totals?.items ?? total} 种作物 · ${totals?.posts ?? posts.length} 位谷民报价`;
    emptyEl.hidden = crops.length === 0 || total > 0;
    noMatchEl.hidden = total === 0 || listBox.childElementCount > 0;
  }

  searchInput.addEventListener("input", render);

  let shownAt = -Infinity;
  function showList(data: MarketResponse<CropPost>) {
    const at = Date.parse(data.now);
    if (at <= shownAt) return;
    shownAt = at;
    posts = data.posts;
    totals = data.totals;
    rankedCrops = rankCrops(posts);
    syncPublishState();
    render();
  }

  let refreshId = 0;
  async function refresh(request = requestMarketSnapshot("crops")) {
    const id = ++refreshId;
    try {
      const data = await request;
      if (id !== refreshId || Date.parse(data.now) <= shownAt) return;
      countdown.sync(data.now, data.resetAt);
      myCrops.syncPeriod();
      if (id !== refreshId) return;
      showList(data);
      loadError.hidden = true;
      writeMarketSnapshot("crops", data);
    } catch (error) {
      if (id !== refreshId) return;
      loadError.hidden = false;
      loadError.textContent = error instanceof Error ? error.message : "菜价加载失败，请稍后再试";
    }
  }

  // ---------- 发布 ----------
  function collectEntries() {
    const entries: { cropId: number; price: number }[] = [];
    for (const { crop, price } of rows.values()) {
      const text = price.value.trim();
      const { min, max } = rangeOf(crop);
      const value = Number(text);
      if (text === "" || !Number.isInteger(value) || value < min || value > max) {
        price.focus();
        toast(`「${crop.name}」的价格请填 ${min}–${max} 的整数`);
        return null;
      }
      entries.push({ cropId: crop.cropId, price: value });
    }
    if (!entries.length) {
      combo.input.focus();
      toast("先选择作物并填写菜价");
      return null;
    }
    return entries;
  }

  publishButton.addEventListener("click", async () => {
    if (busy) return;
    const who = profile.validate();
    if (!who) return;
    const entries = collectEntries();
    if (!entries) return;
    const wasMine = posts?.some(mine);
    busy = true;
    publishButton.disabled = true;
    publishButton.textContent = "发布中…";
    try {
      // 统一走 POST：没有冲突时服务端直接发布或合并；价格冲突返回 409，由 publish() 弹确认框
      const data = await publish<{ post: CropPost }>("/api/market/crops", { profile: who, entries });
      if (!data) return; // 玩家取消了覆盖确认，不做任何修改
      writeProfile(who);
      myCrops.record(data.post, data.post.entries.flatMap(({ cropId, price, updatedAt }) => {
        const crop = cropById.get(cropId);
        return crop ? [{ itemId: cropId, name: crop.name, icon: crop.icon, price, updatedAt }] : [];
      }));
      await refresh(fetchCrops(true));
      // 已发布：直接关闭，close 事件里会清空编辑器
      busy = false;
      marketDialog.close();
      toast(wasMine ? "菜价已更新，谢谢谷民分享 ✦" : "菜价已发布，谢谢谷民分享 ✦");
    } catch (error) {
      handleError(error);
    } finally {
      busy = false;
      publishButton.disabled = false;
      syncPublishState();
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

  countdown.onReset = () => {
    myCrops.syncPeriod();
    posts = [];
    totals = undefined;
    rankedCrops = [];
    syncPublishState();
    render();
    void refresh();
  };
  const cached = readMarketSnapshot<CropPost>("crops");
  if (cached) showList(cached);
  onMarketSnapshot("crops", (data) => {
    showList(data);
    loadError.hidden = true;
  });
  await refresh(initialPosts);
}
