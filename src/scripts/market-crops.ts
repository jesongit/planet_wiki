// 今日菜价 /mutual/crops/ ：行式编辑器 + 按作物分组的报价清单。规格见 docs/mutual-market-plan.md §3、§4。
import { searchQuery } from "./search-query";
import {
  LIMITS,
  PUBLIC_LIST_LIMITS,
  ApiError,
  byVotes,
  copyMarketShare,
  createCombobox,
  createMarketCard,
  createMarketCountdown,
  createMarketRow,
  cropShareFooter,
  el,
  fetchCrops,
  formatMarketShareRow,
  identityKey,
  initDialog,
  initProfile,
  loadCatalog,
  publish,
  priceFragment,
  readProfile,
  toast,
  writeProfile,
  type Combobox,
  type CropPost,
  type MarketCatalog,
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
  const addButton = root!.querySelector<HTMLButtonElement>("[data-add-row]")!;
  const publishButton = root!.querySelector<HTMLButtonElement>("[data-publish]")!;
  const publishStatus = root!.querySelector<HTMLElement>("[data-publish-status]")!;
  const listBox = root!.querySelector<HTMLElement>("[data-list]")!;
  const cardTemplate = root!.querySelector<HTMLTemplateElement>("[data-market-card]")!;
  const searchInput = root!.querySelector<HTMLInputElement>("[data-search]")!;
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
    const lines = rankedCrops.map(({ crop, ranked }) => `${crop.name} ${formatMarketShareRow(ranked[0])}`);
    void copyMarketShare(["作物 价格 昵称 星空码 UID", ...lines, cropShareFooter()].join("\n"));
  });
  const countdown = createMarketCountdown(countdownEl, "crops");
  const catalogRequest = loadCatalog();
  const initialPosts = fetchCrops();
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
  const hasGalaxy = catalog.crops.galaxies.length >= 2;
  const profile = initProfile(root!.querySelector("[data-market-profile]"), () => syncPublishState());
  const saved = readProfile();
  if (saved.nick || saved.starCode || saved.uid) profile.fill(saved);

  // ---------- 行式编辑器 ----------
  interface EditorRow {
    el: HTMLElement;
    galaxy: HTMLSelectElement | null;
    combo: Combobox;
    price: HTMLInputElement;
    /** 输入框旁的参考区间（选了作物才显示） */
    ref: HTMLElement;
  }
  const rows: EditorRow[] = [];

  /** 某作物的价格区间：作物自身为 null 时回退到全局 crops.priceMin / priceMax。 */
  const rangeOf = (cropId: number | undefined) => {
    const crop = cropId === undefined ? undefined : cropById.get(cropId);
    return { min: crop?.priceMin ?? catalog.crops.priceMin, max: crop?.priceMax ?? catalog.crops.priceMax };
  };

  /** 价格输入框的禁用态 / min / max / 占位随所选作物变化（§6.1-4）。 */
  function syncPriceRange(row: EditorRow) {
    const cropId = row.combo.get();
    const { min, max } = rangeOf(cropId);
    if (cropId === undefined) {
      // 未选作物：禁用、不显示任何区间
      row.price.disabled = true;
      row.price.removeAttribute("min");
      row.price.removeAttribute("max");
      row.price.placeholder = "先选作物";
      row.price.title = "先选择作物，价格区间随作物变化";
      row.ref.hidden = true;
      row.ref.replaceChildren();
      return;
    }
    row.price.disabled = false;
    row.price.min = String(min);
    row.price.max = String(max);
    row.price.placeholder = `${min}–${max}`;
    row.price.title = `收购价范围 ${min}–${max}`;
    // 输入框旁的参考区间（§6.4）：「参考区间 图标 12–48 碎钱」
    row.ref.hidden = false;
    row.ref.replaceChildren(document.createTextNode("参考区间 "), priceFragment(null, `${min}–${max}`)!);
  }

  const optionsFor = (galaxyId: string) =>
    crops
      .filter((crop) => !galaxyId || crop.galaxyId === galaxyId)
      .map((crop) => ({ value: crop.cropId, label: crop.name, icon: crop.icon }));

  function addRow(init?: { cropId: number; price: number }) {
    const row = el("div", "market-crop-row");
    let galaxy: HTMLSelectElement | null = null;
    if (hasGalaxy) {
      // 星系下拉仅目录 galaxies ≥ 2 时出现
      galaxy = el("select", "market-input market-select");
      galaxy.setAttribute("aria-label", "星系");
      galaxy.append(new Option("全部星系", ""));
      for (const g of catalog.crops.galaxies) galaxy.append(new Option(g.name, g.id));
      row.append(galaxy);
    }
    const combo = createCombobox({
      label: "作物",
      placeholder: "作物名、ID 或拼音首字母…",
      items: optionsFor(""),
      onSelect: () => {
        // 换了作物：原价格可能超出新区间，清掉让玩家重填
        price.value = "";
        syncPriceRange(entry);
      },
    });
    // 价格：文本框 + 数字键盘，只留得下数字（键入、粘贴、拖入的非数字一律剔除）
    const price = el("input", "market-input market-price-input");
    price.type = "text";
    price.inputMode = "numeric";
    price.pattern = "\\d*";
    price.autocomplete = "off";
    price.setAttribute("aria-label", "收购价");
    const digitsOnly = () => {
      const digits = price.value.replace(/\D/g, "");
      if (digits !== price.value) price.value = digits;
    };
    price.addEventListener("input", digitsOnly);
    price.addEventListener("paste", () => requestAnimationFrame(digitsOnly));
    price.addEventListener("drop", () => requestAnimationFrame(digitsOnly));
    const remove = el("button", "icon-btn", "✕");
    remove.type = "button";
    remove.setAttribute("aria-label", "删除这一行");
    remove.title = "删除这一行";
    const ref = el("span", "market-price-ref");
    ref.hidden = true;
    row.append(combo.root, price, remove, ref);
    rowsBox.append(row);
    const entry: EditorRow = { el: row, galaxy, combo, price, ref };
    rows.push(entry);
    if (init) {
      combo.set(init.cropId);
      price.value = String(init.price);
    }
    syncPriceRange(entry);
    galaxy?.addEventListener("change", () => {
      // 换星系后，作物下拉随之过滤；已选作物不在该星系则清空
      combo.setOptions(optionsFor(galaxy!.value));
      syncPriceRange(entry);
    });
    remove.addEventListener("click", () => {
      row.remove();
      rows.splice(rows.indexOf(entry), 1);
      addButton.disabled = rows.length >= LIMITS.cropEntries;
      if (!rows.length) addRow();
    });
    addButton.disabled = rows.length >= LIMITS.cropEntries;
    return entry;
  }

  addButton.addEventListener("click", () => addRow());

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
    // 打开时才带入已有报价：自己本时段有清单就填进编辑器，否则是一行空报价；同时刷新「历史填写」行
    onOpen: () => {
      profile.refreshHistory();
      rowsBox.replaceChildren();
      rows.length = 0;
      const myPost = posts?.find(mine);
      if (myPost) for (const entry of myPost.entries) addRow(entry);
      if (!rows.length) addRow();
    },
    // 关闭后清空编辑器，下次打开重新带入
    onClosed: () => {
      rowsBox.replaceChildren();
      rows.length = 0;
      addRow();
    },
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
      quotes.sort((a, b) => b.entry.price - a.entry.price || byVotes(a.entry, b.entry));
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
        list.append(createMarketRow({ post, entry, catalogId: crop.cropId, isMine: mine(post), onChanged: () => refresh(fetchCrops(true)), price: entry.price }));
      }
      cards.append(card);
    }
    listBox.replaceChildren(cards);
    countPill.textContent = `${totals?.items ?? total} 种作物 · ${totals?.posts ?? posts.length} 位谷民报价`;
    emptyEl.hidden = crops.length === 0 || total > 0;
    noMatchEl.hidden = total === 0 || listBox.childElementCount > 0;
  }

  searchInput.addEventListener("input", render);

  let refreshId = 0;
  async function refresh(request = fetchCrops()) {
    const id = ++refreshId;
    try {
      const data = await request;
      if (id !== refreshId) return;
      countdown.sync(data.now, data.resetAt);
      if (id !== refreshId) return;
      posts = data.posts;
      totals = data.totals;
      rankedCrops = rankCrops(posts);
      syncPublishState();
      render();
      loadError.hidden = true;
    } catch (error) {
      if (id !== refreshId) return;
      loadError.hidden = false;
      loadError.textContent = error instanceof Error ? error.message : "菜价加载失败，请稍后再试";
    }
  }

  // ---------- 发布 ----------
  function collectEntries() {
    const entries: { cropId: number; price: number }[] = [];
    for (const { combo, price } of rows) {
      const cropId = combo.get();
      const text = price.value.trim();
      if (cropId === undefined && text === "") continue; // 整行没填就忽略
      if (cropId === undefined) {
        combo.input.focus();
        toast("有一行还没选作物");
        return null;
      }
      // 只接受目录里有的作物（目录决定下拉选项，这里兜底再查一次）
      if (!cropById.has(cropId)) {
        combo.input.focus();
        toast("这个作物目前不在菜价目录里，请重新选择");
        return null;
      }
      const { min, max } = rangeOf(cropId);
      const value = Number(text);
      if (text === "" || !Number.isInteger(value) || value < min || value > max) {
        price.focus();
        toast(`「${cropById.get(cropId)?.name ?? "该作物"}」的价格请填 ${min}–${max} 的整数`);
        return null;
      }
      if (entries.some((item) => item.cropId === cropId)) {
        combo.input.focus();
        toast(`「${cropById.get(cropId)?.name ?? "该作物"}」已经报过价了，直接改那一行就好`);
        return null;
      }
      entries.push({ cropId, price: value });
    }
    if (!entries.length) {
      toast("先加一行报价吧");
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
    posts = [];
    totals = undefined;
    rankedCrops = [];
    syncPublishState();
    render();
    void refresh();
  };
  await refresh(initialPosts);
}
