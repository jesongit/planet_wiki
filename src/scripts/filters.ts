import { all, collected, el } from "./journal";
import { searchQuery } from "./search-query";
import { catalogPageSize, compareCatalogNames } from "../lib/catalog-page";
import {
  pillDimensions,
  names,
  placeholders,
  collectLabels,
  defaultCollectMode,
  SEASONS,
  qualityOrder,
  qualityDotClass,
  formatOptionLabel,
  noSortKinds,
  noQualityLabel,
  shopSortOptions,
} from "../lib/filter-config";

function qualityScore(tier: string | undefined, quality: string | undefined, unrankedScore: number): number {
  if (tier === "prismatic") return 50;
  if (tier === "gold") return 40;
  if (tier === "purple") return 30;
  if (tier === "blue") return 20;
  if (tier === "green") return 15;
  if (tier === "white" || tier === "gray") return 5;
  const q = quality || "";
  if (q && qualityOrder[q] !== undefined) return 50 - qualityOrder[q] * 10;
  return unrankedScore;
}

export function getLocalTimeContext() {
  const now = new Date();
  const h = now.getHours();
  const m = now.getMinutes();
  const month = now.getMonth() + 1;
  const period = h >= 6 && h < 18 ? "白天" : "夜晚";
  const season =
    month >= 3 && month <= 5
      ? "春季"
      : month >= 6 && month <= 8
        ? "夏季"
        : month >= 9 && month <= 11
          ? "秋季"
          : "冬季";
  const hhmm = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  return { hhmm, period, season };
}

function matchesNow(node: HTMLElement, ctx: ReturnType<typeof getLocalTimeContext>) {
  const time = node.dataset.time || "全天";
  const season = node.dataset.season || "全年";
  const timeOk = !time || time.includes("全天") || time.includes("任意") || time.includes(ctx.period);
  const seasonOk = !season || season.includes("全年") || season.includes("任意") || season.includes(ctx.season);
  return timeOk && seasonOk;
}

function isAchievementFull(node: HTMLElement): boolean {
  const tierNodes = all<HTMLElement>('[data-entry-actions][data-kind="achievement-tiers"]', node);
  if (!tierNodes.length) return false;
  return tierNodes.every((nodeEl) => collected("achievement-tiers", nodeEl.dataset.id!));
}

function isCropFull(node: HTMLElement): boolean {
  // 新结构：每张卡就是一个产物形态，直接按该条目判断
  if (node.querySelector('[data-entry-actions][data-kind="crop-variants"]')) {
    const entry = node.querySelector<HTMLElement>('[data-entry-actions][data-kind="crop-variants"]')!;
    return collected("crop-variants", entry.dataset.id!);
  }
  const ids = (node.dataset.cropIds || "").split(",").filter(Boolean);
  if (!ids.length) return false;
  return ids.every((id) => collected("crop-variants", id));
}

function isCardCollected(kind: string, node: HTMLElement): boolean {
  if (kind === "achievements") return isAchievementFull(node);
  if (kind === "crops") return isCropFull(node);
  if (kind === "gathering" && !node.hasAttribute("data-outside-codex")) return collected("codex", node.dataset.id || "");
  return collected(kind, node.dataset.id || "");
}

function extractNumericId(node: HTMLElement, fallbackIndex: number, dataId: string | undefined): number {
  const raw = dataId || node.id.match(/\d+/)?.[0] || "";
  return raw && /^\d+$/.test(raw) ? Number(raw) : fallbackIndex;
}

type SortField = "id" | "name" | "quality" | "missing" | "days" | "stamina" | "price";

/** 解析卡片上的数值属性；缺失或非数值返回 NaN（排序时始终排在最后）。 */
function numericAttr(value: string | undefined): number {
  const raw = (value || "").trim();
  if (!raw) return NaN;
  // 兼容「3–5 天」「3~5」这类区间：取第一个数字。
  const first = raw.match(/-?\d+(?:\.\d+)?/)?.[0];
  return first === undefined ? NaN : Number(first);
}

export function filters(root: HTMLElement) {
  const kind = root.dataset.filters!;
  const shop = kind === "shop";
  const defaultSort = shop ? shopSortOptions[0].field : "id";
  const shelfTabs: Record<string, string> = JSON.parse(root.dataset.catalogShelfTabs ?? "{}");
  const unrankedScore = kind === "furniture" || kind === "appearance" ? 0 : 10;
  root.classList.add("toolbar", "filter-panel");

  // [data-crop-card]（crops 页「种子来源速查」小卡）也带 data-name，但不是图鉴卡片：排除，避免被分页/搜索隐藏。
  // 建索引只读属性、不触发布局：每张卡取一次 dataset 后在内存里解析，单次遍历同时得出各维度是否存在。
  const cards = all("[data-name]:not([data-crop-card])").map((node, index) => {
    const ds = node.dataset;
    const tier = ds.tier;
    const quality = ds.quality;
    return {
      node,
      parent: node.parentElement,
      section: node.closest("section"),
      index,
      outside: node.hasAttribute("data-outside-codex") ? 1 : 0,
      numId: extractNumericId(node, index, ds.id),
      name: (ds.name || "").trim(),
      ids: [ds.id, ds.searchIds, ds.rowIds, node.id.match(/\d+$/)?.[0]].join(" "),
      qualityRank: qualityScore(tier, quality, unrankedScore),
      days: numericAttr(ds.days),
      stamina: numericAttr(ds.stamina),
      price: numericAttr(ds.price),
      hasQuality: Boolean(tier || (quality && quality !== noQualityLabel)),
      text: undefined as string | undefined,
    };
  });

  const sections = new Set(cards.map((c) => c.section).filter((s): s is HTMLElement => s !== null));
  const sectionOrder = new Map<HTMLElement | null, number>();
  for (const card of cards) {
    if (!sectionOrder.has(card.parent)) sectionOrder.set(card.parent, sectionOrder.size);
  }
  const hasQuality = cards.some((c) => c.hasQuality);
  const hasCollectState = Boolean(collectLabels[kind]);
  const hasDays = cards.some((c) => !Number.isNaN(c.days));
  const hasStamina = cards.some((c) => !Number.isNaN(c.stamina));

  const initialCollectMode = hasCollectState ? defaultCollectMode : "all";
  let collectMode: "all" | "missing" | "done" = initialCollectMode;
  let nowOnly = kind === "creatures" && new URLSearchParams(location.search).get("now") === "1";
  let sortField: SortField = defaultSort;
  let sortDir: "asc" | "desc" = "asc";
  let collapsed = false;
  const selectedPills = new Map<string, string>();
  const selectedSeasons = new Set<string>();

  // 1. 顶部搜索栏 + 收起展开按钮（优先复用静态预渲染骨架，无则现场创建）
  const prerendered = Boolean(root.querySelector(".filter-search-row"));
  let searchRow = root.querySelector<HTMLDivElement>(".filter-search-row")!;
  let searchWrap = root.querySelector<HTMLDivElement>(".filter-search-box")!;
  let input = root.querySelector<HTMLInputElement>(".filter-search-box input")!;
  let clearBtn = root.querySelector<HTMLButtonElement>(".filter-clear-btn")!;
  let quickTools = root.querySelector<HTMLDivElement>(".filter-quick-tools")!;
  let toggleBtn = root.querySelector<HTMLButtonElement>(".filter-collapse-btn")!;
  let resetBtn = root.querySelector<HTMLButtonElement>(".filter-reset-btn")!;
  let output = root.querySelector<HTMLElement>(".count-badge")!;

  if (!prerendered) {
    searchRow = el("div");
    searchRow.className = "filter-search-row";

    searchWrap = el("div");
    searchWrap.className = "filter-search-box";

    input = el("input");
    input.type = "search";
    input.className = "input-box";
    input.placeholder = placeholders[kind] || "输入关键词筛选...";
    input.setAttribute("aria-label", "按关键词、ID 或拼音首字母筛选");

    clearBtn = el("button", "清除");
    clearBtn.type = "button";
    clearBtn.className = "filter-clear-btn";
    clearBtn.hidden = true;

    quickTools = el("div");
    quickTools.className = "filter-quick-tools";

    toggleBtn = el("button", "收起筛选 ▴");
    toggleBtn.type = "button";
    toggleBtn.className = "filter-collapse-btn";
    toggleBtn.setAttribute("aria-expanded", "true");

    resetBtn = el("button", "重置筛选");
    resetBtn.type = "button";
    resetBtn.className = "filter-reset-btn";
    resetBtn.hidden = true;

    output = el("output");
    output.className = "count-badge";

    searchWrap.append(input, clearBtn);
    quickTools.append(toggleBtn, resetBtn, output);
    searchRow.append(searchWrap, quickTools);
    root.append(searchRow);
  }

  clearBtn.onclick = () => {
    input.value = "";
    clearBtn.hidden = true;
    input.focus();
    update();
  };

  const nowBtnExisting = quickTools.querySelector<HTMLButtonElement>(".filter-now-btn");
  let nowBtn: HTMLButtonElement | undefined;
  if (kind === "creatures") {
    const ctx = getLocalTimeContext();
    if (nowBtnExisting) {
      nowBtn = nowBtnExisting;
    } else {
      nowBtn = el("button", "⚡ 此刻可抓");
      nowBtn.type = "button";
      nowBtn.className = "filter-now-btn";
      quickTools.prepend(nowBtn);
    }
    nowBtn.title = `当前 ${ctx.hhmm}（${ctx.period} · ${ctx.season}）出没且未标记`;
    nowBtn.setAttribute("aria-pressed", String(nowOnly));
    nowBtn.classList.toggle("active", nowOnly);
  } else {
    nowBtnExisting?.remove();
  }

  // 2. 筛选行：优先接管静态预渲染的 DOM（仅绑定行为），否则现场创建
  const pillGroupSyncers: Array<() => void> = [];
  let syncCollectState: (() => void) | undefined;
  let syncSortPills: () => void = () => {};
  const prerenderedRows = prerendered ? all<HTMLElement>(".filter-group-row[data-dim]", root) : [];
  const adoptedDims = new Set<string>(prerenderedRows.map((row) => row.dataset.dim!));

  const wireSeasonRow = (row: HTMLElement) => {
    const btns = all<HTMLButtonElement>(".filter-pill", row);
    const allBtn = btns[0];
    const seasonBtns = btns.slice(1);
    const syncSeasonPills = () => {
      const isAll = selectedSeasons.size === 0 || selectedSeasons.size === SEASONS.length;
      if (selectedSeasons.size === SEASONS.length) selectedSeasons.clear();
      allBtn.classList.toggle("active", isAll);
      allBtn.setAttribute("aria-pressed", String(isAll));
      for (const btn of seasonBtns) {
        const on = selectedSeasons.has(btn.dataset.val!);
        btn.classList.toggle("active", on);
        btn.setAttribute("aria-pressed", String(on));
      }
    };
    allBtn.onclick = () => {
      selectedSeasons.clear();
      syncSeasonPills();
      update();
    };
    for (const btn of seasonBtns) {
      const s = btn.dataset.val!;
      btn.onclick = () => {
        if (selectedSeasons.has(s)) selectedSeasons.delete(s);
        else selectedSeasons.add(s);
        syncSeasonPills();
        update();
      };
    }
    pillGroupSyncers.push(syncSeasonPills);
  };

  const wirePillRow = (row: HTMLElement, key: string) => {
    const creatureWeather = kind === "creatures" && key === "weather";
    const buttons = all<HTMLButtonElement>(".filter-pill", row);
    const syncGroup = () => {
      const activeVal = selectedPills.get(key) || "";
      for (const btn of buttons) {
        const isOn = (btn.dataset.val || "") === activeVal;
        btn.classList.toggle("active", isOn);
        btn.setAttribute("aria-pressed", String(isOn));
      }
    };
    for (const btn of buttons) {
      const val = btn.dataset.val || "";
      btn.onclick = () => {
        if (val === "" || selectedPills.get(key) === val) selectedPills.delete(key);
        else selectedPills.set(key, val);
        syncGroup();
        update();
        if (creatureWeather && val) {
          (matched[0]?.section || output).scrollIntoView({ block: "start", behavior: "instant" });
        }
      };
    }
    pillGroupSyncers.push(syncGroup);
  };

  const wireCollectRow = (row: HTMLElement) => {
    const stateBtns = all<HTMLButtonElement>(".filter-pill", row);
    syncCollectState = () => {
      for (const btn of stateBtns) {
        const on = btn.dataset.val === collectMode;
        btn.classList.toggle("active", on);
        btn.setAttribute("aria-pressed", String(on));
      }
      if (nowBtn) {
        nowBtn.classList.toggle("active", nowOnly);
        nowBtn.setAttribute("aria-pressed", String(nowOnly));
      }
    };
    for (const btn of stateBtns) {
      const val = (btn.dataset.val || "all") as "all" | "missing" | "done";
      btn.onclick = () => {
        collectMode = collectMode === val ? "all" : val;
        if (collectMode === "done") nowOnly = false;
        syncCollectState!();
        update();
      };
    }
    pillGroupSyncers.push(syncCollectState);
  };

  const wireSortRow = (row: HTMLElement) => {
    const sortBtns = all<HTMLButtonElement>(".filter-pill", row).map((btn) => ({
      opt: {
        field: (btn.dataset.field || "id") as SortField,
        label: btn.dataset.origlabel || btn.textContent || "",
        defaultDir: (btn.dataset.dir as "asc" | "desc") || "asc",
        toggleable: btn.dataset.toggleable === "true",
      },
      btn,
    }));
    syncSortPills = () => {
      for (const { opt, btn } of sortBtns) {
        const on = opt.field === sortField;
        btn.classList.toggle("active", on);
        btn.setAttribute("aria-pressed", String(on));
        if (!opt.toggleable || !on) {
          btn.textContent = opt.label;
        } else {
          const arrow = sortDir === "asc" ? "↑" : "↓";
          // 「标记」排序：↑ 未标记优先，↓ 已标记优先（行为与其它可切换排序一致）
          btn.textContent = `${opt.label} ${arrow}`;
        }
      }
    };
    for (const { opt, btn } of sortBtns) {
      btn.onclick = () => {
        if (sortField === opt.field) {
          if (!opt.toggleable) return;
          sortDir = sortDir === "asc" ? "desc" : "asc";
        } else {
          sortField = opt.field;
          sortDir = opt.defaultDir;
        }
        syncSortPills();
        update();
      };
    }
  };

  for (const row of prerenderedRows) {
    const dim = row.dataset.dim!;
    if (dim === "season") wireSeasonRow(row);
    else if (dim === "collect") wireCollectRow(row);
    else if (dim === "sort" && !noSortKinds.has(kind)) wireSortRow(row);
    else wirePillRow(row, dim);
  }

  const collapsibleExisting = root.querySelector<HTMLDivElement>(".filter-collapsible");
  const collapsible = collapsibleExisting || el("div");
  collapsible.className = "filter-collapsible";
  const rowsContainer =
    (prerendered && collapsible.querySelector<HTMLDivElement>(".filter-panel-rows")) || el("div");
  rowsContainer.className = "filter-panel-rows";

  // 一行一种条件（仅创建未被预渲染覆盖的维度）
  for (const key of pillDimensions[kind] || []) {
    if (adoptedDims.has(key)) continue;
    if (key === "season") {
      const frow = el("div");
      frow.className = "filter-group-row";
      const flabel = el("span", names[key] || key);
      flabel.className = "filter-group-label";
      const fbody = el("div");
      fbody.className = "filter-group-pills";
      fbody.setAttribute("role", "group");
      fbody.setAttribute("aria-label", "选择季节");

      const allBtn = el("button", "全部");
      allBtn.type = "button";
      allBtn.className = "filter-pill active";
      allBtn.setAttribute("aria-pressed", "true");

      const seasonBtns: HTMLButtonElement[] = [];
      const syncSeasonPills = () => {
        const isAll = selectedSeasons.size === 0 || selectedSeasons.size === SEASONS.length;
        if (selectedSeasons.size === SEASONS.length) selectedSeasons.clear();
        allBtn.classList.toggle("active", isAll);
        allBtn.setAttribute("aria-pressed", String(isAll));
        for (const btn of seasonBtns) {
          const on = selectedSeasons.has(btn.dataset.val!);
          btn.classList.toggle("active", on);
          btn.setAttribute("aria-pressed", String(on));
        }
      };

      allBtn.onclick = () => {
        selectedSeasons.clear();
        syncSeasonPills();
        update();
      };
      fbody.append(allBtn);

      for (const s of SEASONS) {
        const btn = el("button", s);
        btn.type = "button";
        btn.className = "filter-pill";
        btn.dataset.val = s;
        btn.setAttribute("aria-pressed", "false");
        btn.onclick = () => {
          if (selectedSeasons.has(s)) selectedSeasons.delete(s);
          else selectedSeasons.add(s);
          syncSeasonPills();
          update();
        };
        seasonBtns.push(btn);
        fbody.append(btn);
      }

      pillGroupSyncers.push(syncSeasonPills);
      frow.append(flabel, fbody);
      rowsContainer.append(frow);
      continue;
    }

    const rawValues = [...new Set(cards.flatMap((c) => (c.node.dataset[key] || "").split("、")).filter(Boolean))];
    const creatureWeather = kind === "creatures" && key === "weather";
    if (rawValues.length <= 1 && !creatureWeather) continue;
    if (key === "quality") {
      rawValues.sort((a, b) => (qualityOrder[a] ?? 99) - (qualityOrder[b] ?? 99));
    }

    const frow = el("div");
    frow.className = "filter-group-row";
    const groupLabel = creatureWeather ? "天气" : names[key] || key;
    const flabel = el("span", groupLabel);
    flabel.className = "filter-group-label";
    const fbody = el("div");
    fbody.className = rawValues.length > 14 ? "filter-group-pills is-many" : "filter-group-pills";
    fbody.setAttribute("role", "group");
    fbody.setAttribute("aria-label", groupLabel);

    const buttons: HTMLButtonElement[] = [];
    const makePill = (val: string, text: string) => {
      const btn = el("button");
      btn.type = "button";
      btn.className = val === "" ? "filter-pill active" : "filter-pill";
      btn.dataset.val = val;
      btn.setAttribute("aria-pressed", String(val === ""));
      if (key === "quality" && val) {
        const dot = el("i");
        dot.className = `tier-dot ${qualityDotClass(val)}`;
        btn.append(dot, el("span", text));
      } else {
        btn.textContent = text;
      }
      btn.onclick = () => {
        if (val === "" || selectedPills.get(key) === val) selectedPills.delete(key);
        else selectedPills.set(key, val);
        syncGroup();
        update();
        if (creatureWeather && val) {
          (matched[0]?.section || output).scrollIntoView({ block: "start", behavior: "instant" });
        }
      };
      buttons.push(btn);
      return btn;
    };

    const syncGroup = () => {
      const activeVal = selectedPills.get(key) || "";
      for (const btn of buttons) {
        const isOn = (btn.dataset.val || "") === activeVal;
        btn.classList.toggle("active", isOn);
        btn.setAttribute("aria-pressed", String(isOn));
      }
    };

    fbody.append(makePill("", "全部"));
    for (const value of rawValues) {
      const label = formatOptionLabel(key, value);
      fbody.append(makePill(value, label));
    }

    pillGroupSyncers.push(syncGroup);
    frow.append(flabel, fbody);
    (creatureWeather ? root : rowsContainer).append(frow);
  }

  // 收录/收集状态单独成行（未预渲染时才创建）
  if (hasCollectState && !adoptedDims.has("collect")) {
    const meta = collectLabels[kind];
    const frow = el("div");
    frow.className = "filter-group-row";
    const flabel = el("span", meta.label);
    flabel.className = "filter-group-label";
    const fbody = el("div");
    fbody.className = "filter-group-pills";
    fbody.setAttribute("role", "group");
    fbody.setAttribute("aria-label", `${meta.label}状态`);

    const stateOptions: Array<{ val: "all" | "missing" | "done"; text: string }> = [
      { val: "all", text: "全部" },
      { val: "missing", text: meta.missing },
      { val: "done", text: meta.done },
    ];
    const stateBtns: HTMLButtonElement[] = [];

    syncCollectState = () => {
      for (const btn of stateBtns) {
        const on = btn.dataset.val === collectMode;
        btn.classList.toggle("active", on);
        btn.setAttribute("aria-pressed", String(on));
      }
      if (nowBtn) {
        nowBtn.classList.toggle("active", nowOnly);
        nowBtn.setAttribute("aria-pressed", String(nowOnly));
      }
    };

    for (const opt of stateOptions) {
      const btn = el("button", opt.text);
      btn.type = "button";
      btn.className = opt.val === collectMode ? "filter-pill active" : "filter-pill";
      btn.dataset.val = opt.val;
      btn.setAttribute("aria-pressed", String(opt.val === collectMode));
      btn.onclick = () => {
        collectMode = collectMode === opt.val ? "all" : opt.val;
        if (collectMode === "done") nowOnly = false;
        syncCollectState!();
        update();
      };
      stateBtns.push(btn);
      fbody.append(btn);
    }

    pillGroupSyncers.push(syncCollectState);
    frow.append(flabel, fbody);
    rowsContainer.append(frow);
  }

  if (hasCollectState && nowBtn) {
    nowBtn.onclick = () => {
      nowOnly = !nowOnly;
      if (nowOnly && collectMode === "done") collectMode = initialCollectMode;
      syncCollectState?.();
      update();
    };
  }

  // 3. 排序行（单按钮点击切换升降序；未预渲染时才创建）。
  // noSortKinds 的图鉴不提供排序：既不创建 UI，也不接管任何预渲染的排序行；sortField 恒为 "id"，保持默认顺序。
  if (!noSortKinds.has(kind) && !adoptedDims.has("sort")) {
    const sortRow = el("div");
    sortRow.className = "filter-group-row filter-sort-row";

    const sortLabel = el("span", "排序");
    sortLabel.className = "filter-group-label";

    const sortPills = el("div");
    sortPills.className = "filter-group-pills";
    sortPills.setAttribute("role", "group");
    sortPills.setAttribute("aria-label", "排序方式");

    const sortOptions: Array<{ field: SortField; label: string; defaultDir: "asc" | "desc"; toggleable: boolean }> = [
      { field: "id", label: "默认", defaultDir: "asc", toggleable: false },
      { field: "name", label: "名称", defaultDir: "asc", toggleable: true },
    ];
    if (hasQuality) {
      sortOptions.push({ field: "quality", label: "品质", defaultDir: "desc", toggleable: true });
    }
    if (hasDays) {
      sortOptions.push({ field: "days", label: "成熟天数", defaultDir: "asc", toggleable: true });
    }
    if (hasStamina) {
      sortOptions.push({ field: "stamina", label: "力气", defaultDir: "desc", toggleable: true });
    }
    if (hasCollectState) {
      sortOptions.push({ field: "missing", label: "标记", defaultDir: "asc", toggleable: true });
    }

    const sortBtns: Array<{ opt: (typeof sortOptions)[number]; btn: HTMLButtonElement }> = [];
    syncSortPills = () => {
      for (const { opt, btn } of sortBtns) {
        const on = opt.field === sortField;
        btn.classList.toggle("active", on);
        btn.setAttribute("aria-pressed", String(on));
        if (!opt.toggleable) {
          btn.textContent = opt.label;
        } else if (!on) {
          btn.textContent = opt.label;
        } else {
          const arrow = sortDir === "asc" ? "↑" : "↓";
          // 「标记」排序：↑ 未标记优先，↓ 已标记优先（行为与其它可切换排序一致）
          btn.textContent = `${opt.label} ${arrow}`;
        }
      }
    };

    for (const opt of shop ? shopSortOptions.map(({ dir, ...opt }) => ({ ...opt, defaultDir: dir })) : sortOptions) {
      const btn = el("button", opt.label);
      btn.type = "button";
      btn.className = opt.field === defaultSort ? "filter-pill active" : "filter-pill";
      btn.setAttribute("aria-pressed", String(opt.field === defaultSort));
      btn.onclick = () => {
        if (sortField === opt.field) {
          if (!opt.toggleable) return;
          sortDir = sortDir === "asc" ? "desc" : "asc";
        } else {
          sortField = opt.field;
          sortDir = opt.defaultDir;
        }
        syncSortPills();
        update();
      };
      sortBtns.push({ opt, btn });
      sortPills.append(btn);
    }

    sortRow.append(sortLabel, sortPills);
    rowsContainer.append(sortRow);
  }

  collapsible.append(rowsContainer);
  if (!prerendered) root.append(collapsible);

  // 筛选条件默认收起（移动端尤其）；仅当筛选+排序总行数 > 3 时才提供收起/展开
  const canCollapse = rowsContainer.childElementCount > 3;
  collapsed =
    canCollapse && typeof window !== "undefined" && window.matchMedia("(max-width: 760px)").matches;
  collapsible.hidden = collapsed;
  collapsible.setAttribute("data-ready", "");
  toggleBtn.hidden = !canCollapse;
  if (canCollapse) syncToggleLabel(0);

  function syncToggleLabel(activeFilterCount: number) {
    if (!canCollapse) return;
    toggleBtn.setAttribute("aria-expanded", String(!collapsed));
    toggleBtn.classList.toggle("has-active", collapsed && activeFilterCount > 0);
    if (collapsed) {
      toggleBtn.textContent = activeFilterCount > 0 ? `展开筛选 (${activeFilterCount}) ▾` : "展开筛选 ▾";
    } else {
      toggleBtn.textContent = "收起筛选 ▴";
    }
  }

  toggleBtn.onclick = () => {
    collapsed = !collapsed;
    collapsible.hidden = collapsed;
    syncToggleLabel(countActiveFilters());
  };

  resetBtn.onclick = () => {
    input.value = "";
    clearBtn.hidden = true;
    collectMode = initialCollectMode;
    nowOnly = false;
    sortField = defaultSort;
    sortDir = "asc";
    selectedPills.clear();
    selectedSeasons.clear();
    pillGroupSyncers.forEach((fn) => fn());
    syncSortPills();
    update();
  };

  // 4. 紧凑分页导航
  const pageSize = catalogPageSize;
  const paginated = cards.length > pageSize;
  let page = 0;
  let matched = cards;
  const pagers: {
    nav: HTMLElement;
    prev: HTMLButtonElement;
    next: HTMLButtonElement;
    numbers: HTMLOListElement;
    label: HTMLElement;
    controls: HTMLElement;
    keepSummary: boolean;
  }[] = [];

  if (paginated) {
    const staticPagers = all("[data-catalog-static-pagination]", root.closest("main") ?? document);
    for (let i = 0; i < 2; i++) {
      const existing = staticPagers[i];
      const nav = existing ?? el("nav");
      nav.className = i === 0 ? "catalog-pagination is-top" : "catalog-pagination is-bottom";
      nav.setAttribute("aria-label", i ? "图鉴底部分页" : "图鉴顶部分页");
      nav.removeAttribute("data-catalog-static-pagination");
      const keepSummary = i === 0 && Boolean(existing);
      nav.toggleAttribute("data-catalog-page-summary", keepSummary);

      const label = nav.querySelector<HTMLElement>(".catalog-pagination-label") ?? el("span");
      label.className = "catalog-pagination-label";
      if (i === 0) {
        label.setAttribute("role", "status");
        label.setAttribute("aria-atomic", "true");
      }

      const controls = nav.querySelector<HTMLElement>(".catalog-pagination-controls") ?? el("div");
      controls.className = "catalog-pagination-controls";

      const prev = el("button", "‹");
      const next = el("button", "›");
      prev.type = next.type = "button";
      prev.className = next.className = "page-btn page-arrow";
      prev.setAttribute("aria-label", "上一页");
      next.setAttribute("aria-label", "下一页");
      prev.title = "上一页";
      next.title = "下一页";
      prev.onclick = () => changePage(page - 1);
      next.onclick = () => changePage(page + 1);

      const numbers = controls.querySelector<HTMLOListElement>(".catalog-pagination-numbers") ?? el("ol");
      numbers.className = "catalog-pagination-numbers";
      numbers.setAttribute("aria-label", "选择页码");

      controls.replaceChildren(prev, numbers, next);
      if (!existing) {
        nav.append(label, controls);
        if (i === 0) root.append(nav);
        else {
          const last = cards.at(-1)?.node;
          (last?.closest("section") || last?.parentElement)?.after(nav);
        }
      }
      pagers.push({ nav, prev, next, numbers, label, controls, keepSummary });
    }
  } else {
    // SSR 预渲染了客户端分页骨架，但实际卡片数不足一页：移除骨架，避免留下不可用的分页
    all("[data-catalog-client-pager]").forEach((nav) => nav.remove());
  }

  function countActiveFilters(): number {
    let count = selectedPills.size;
    if (selectedSeasons.size > 0 && selectedSeasons.size < SEASONS.length) count++;
    if (collectMode !== initialCollectMode) count++;
    if (sortField !== defaultSort || sortDir !== "asc") count++;
    return count;
  }

  function compareCards(a: (typeof cards)[number], b: (typeof cards)[number]): number {
    // 最高优先级：非图鉴卡片（data-outside-codex）永远排在图鉴卡片之后，对所有排序（含默认）生效。
    if (a.outside !== b.outside) return a.outside - b.outside;
    const parentDiff = (sectionOrder.get(a.parent) ?? 0) - (sectionOrder.get(b.parent) ?? 0);
    if (parentDiff !== 0) return parentDiff;

    let diff = 0;
    if (sortField === "name") {
      diff = shop ? compareCatalogNames(a.name, b.name) : a.name.localeCompare(b.name, "zh-CN");
      if (sortDir === "desc") diff = -diff;
    } else if (sortField === "quality") {
      // 商店的无品质分类始终排在最后，升序和降序都一样。
      if (shop && a.hasQuality !== b.hasQuality) return a.hasQuality ? -1 : 1;
      diff = sortDir === "desc" ? b.qualityRank - a.qualityRank : a.qualityRank - b.qualityRank;
    } else if (sortField === "missing") {
      const aDone = isCardCollected(kind, a.node) ? 1 : 0;
      const bDone = isCardCollected(kind, b.node) ? 1 : 0;
      diff = sortDir === "asc" ? aDone - bDone : bDone - aDone;
    } else if (sortField === "days" || sortField === "stamina" || sortField === "price") {
      // 数值排序：没有该属性的卡片无论升降序都排在最后。
      const aNum = a[sortField];
      const bNum = b[sortField];
      const aMissing = Number.isNaN(aNum);
      const bMissing = Number.isNaN(bNum);
      if (aMissing !== bMissing) diff = aMissing ? 1 : -1;
      else if (!aMissing) diff = sortDir === "asc" ? aNum - bNum : bNum - aNum;
    }
    if (diff !== 0) return diff;
    if (sortField === "id" && (kind === "furniture" || kind === "appearance")) return a.index - b.index;
    if (a.numId !== b.numId) return a.numId - b.numId;
    return a.index - b.index;
  }

  function applyDomOrder(ordered: typeof cards) {
    const byParent = new Map<HTMLElement, HTMLElement[]>();
    for (const c of ordered) {
      if (!c.parent) continue;
      let list = byParent.get(c.parent);
      if (!list) {
        list = [];
        byParent.set(c.parent, list);
      }
      list.push(c.node);
    }
    for (const [parent, nodes] of byParent) {
      // 仅当该容器的现有子顺序与目标顺序不同才移动 DOM（默认排序、SSR 顺序一致时零写入）。
      const current = parent.children;
      if (current.length === nodes.length) {
        let same = true;
        for (let i = 0; i < nodes.length; i++) {
          if (current[i] !== nodes[i]) { same = false; break; }
        }
        if (same) continue;
      }
      const frag = document.createDocumentFragment();
      for (const n of nodes) frag.append(n);
      parent.append(frag);
    }
  }

  function paintPage() {
    const pages = Math.max(1, Math.ceil(matched.length / pageSize));
    page = Math.max(0, Math.min(page, pages - 1));
    const visible = new Set(paginated ? matched.slice(page * pageSize, (page + 1) * pageSize) : matched);
    const shown = new Set<HTMLElement | null>();
    for (const card of cards) {
      const hidden = !visible.has(card);
      if (card.node.hidden !== hidden) card.node.hidden = hidden;
      if (!hidden) shown.add(card.section);
    }
    sections.forEach((s) => {
      const hide = !shown.has(s);
      if (s.hidden !== hide) s.hidden = hide;
    });
    if (root.closest("main")?.querySelector("[data-catalog-cards]")) {
      document.dispatchEvent(new Event("catalogpagechange"));
    }

    const start = Math.max(1, Math.min(page - 1, pages - 4));
    const end = Math.min(pages - 2, Math.max(page + 1, 3));
    const pageNumbers = new Set([0, pages - 1]);
    for (let n = start; n <= end; n++) pageNumbers.add(n);
    const ordered = [...pageNumbers].sort((a, b) => a - b);

    for (const { nav, prev, next, numbers, label, controls, keepSummary } of pagers) {
      const singlePage = pages <= 1;
      nav.hidden = singlePage && !keepSummary;
      if (nav.hidden) continue;
      const first = matched.length ? page * pageSize + 1 : 0;
      const last = Math.min((page + 1) * pageSize, matched.length);
      label.textContent = matched.length
        ? `${first}–${last} / ${matched.length} 条 · 第 ${page + 1}/${pages} 页`
        : "0 条匹配结果";
      controls.hidden = singlePage;
      if (singlePage) continue;
      prev.disabled = page === 0;
      next.disabled = page >= pages - 1;
      numbers.replaceChildren();
      ordered.forEach((n, index) => {
        if (index > 0 && n - ordered[index - 1] > 1) {
          const gap = el("li", "…");
          gap.className = "catalog-pagination-gap";
          gap.setAttribute("aria-hidden", "true");
          numbers.append(gap);
        }
        const item = el("li");
        const button = el("button", String(n + 1));
        button.type = "button";
        button.className = n === page ? "page-btn active" : "page-btn";
        button.setAttribute("aria-label", `第 ${n + 1} 页`);
        if (n === page) {
          button.setAttribute("aria-current", "page");
          button.setAttribute("aria-pressed", "true");
        }
        button.onclick = () => changePage(n);
        item.append(button);
        numbers.append(item);
      });
    }
  }

  function changePage(next: number) {
    page = next;
    paintPage();
    root.scrollIntoView({ block: "start", behavior: "instant" });
    pagers[0]?.numbers.querySelector<HTMLButtonElement>('[aria-current="page"]')?.focus({ preventScroll: true });
  }

  function revealHash() {
    let anchor: string;
    try {
      anchor = decodeURIComponent(location.hash.slice(1));
    } catch {
      return;
    }
    let target = document.getElementById(anchor);
    if (shop) {
      const shelfId = anchor.match(/^tab-(\d+)$/)?.[1];
      const shelf = shelfId && shelfTabs[shelfId];
      if (shelf) {
        selectedPills.set("shelf", shelf);
        pillGroupSyncers.forEach((sync) => sync());
        update();
        return;
      }
      if (!/^\d+$/.test(anchor)) return;
      // 合并行的片段也指向同一张商品卡，必要时清除筛选以便定位。
      target ??= root.closest("main")?.querySelector<HTMLElement>(`[data-row-ids~="${anchor}"]`) ?? null;
      if (target && !matched.some(({ node }) => node === target)) resetBtn.click();
      if (target) {
        root.closest("main")?.querySelector(".shop-card.is-highlight")?.classList.remove("is-highlight");
        target.classList.add("is-highlight");
      }
    }
    const targetCard = target && target.closest<HTMLElement>("[data-name]");
    if (hasCollectState && collectMode === "missing" && targetCard && isCardCollected(kind, targetCard)) {
      collectMode = "all";
      syncCollectState?.();
      update();
    }
    const index = matched.findIndex(({ node }) => node === target || (target !== null && node.contains(target)));
    if (index < 0) return;
    page = Math.floor(index / pageSize);
    paintPage();
    requestAnimationFrame(() => target?.scrollIntoView({ block: "center", behavior: "instant" }));
  }

  function update() {
    const { text: q, matches } = searchQuery(input.value);
    clearBtn.hidden = q.length === 0;
    const ctx = nowOnly ? getLocalTimeContext() : null;
    const filterBySeason = selectedSeasons.size > 0 && selectedSeasons.size < SEASONS.length;

    const activeFilterCount = countActiveFilters();
    resetBtn.hidden = q.length === 0 && !nowOnly && activeFilterCount === 0;
    syncToggleLabel(activeFilterCount);

    matched = [];

    for (const card of cards) {
      const { node } = card;
      const hideByQuery = q.length > 0 && !matches(card.name,
        card.text ??= [node.dataset.en, node.textContent].join(" ").toLowerCase(), card.ids);

      let hideByCollect = false;
      if (hasCollectState && (collectMode !== "all" || nowOnly)) {
        const done = isCardCollected(kind, node);
        if (nowOnly || collectMode === "missing") hideByCollect = done;
        else if (collectMode === "done") hideByCollect = !done;
      }

      const hideByNow = ctx ? !matchesNow(node, ctx) : false;

      let hideByPill = false;
      for (const [key, val] of selectedPills) {
        const parts = (node.dataset[key] || "").split("、");
        if (!parts.includes(val)) {
          hideByPill = true;
          break;
        }
      }

      let hideBySeason = false;
      if (filterBySeason) {
        const rawSeason = node.dataset.season || "";
        const isAllYear = !rawSeason || rawSeason.includes("全年") || rawSeason.includes("任意");
        if (!isAllYear) {
          const parts = rawSeason.split("、");
          hideBySeason = !parts.some((p) => selectedSeasons.has(p));
        }
      }

      if (!(hideByQuery || hideByCollect || hideByNow || hideByPill || hideBySeason)) {
        matched.push(card);
      }
    }

    matched.sort(compareCards);
    applyDomOrder(matched);
    page = 0;
    paintPage();
    output.textContent = matched.length ? `共 ${matched.length} / ${cards.length}` : "0 匹配";
  }

  let pendingFrame = 0;
  input.oninput = () => {
    cancelAnimationFrame(pendingFrame);
    pendingFrame = requestAnimationFrame(update);
  };
  document.addEventListener("journalchange", () => {
    if (collectMode !== "all" || nowOnly || sortField === "missing") update();
  });
  if (shop) syncSortPills();
  update();
  if (paginated || shop || hasCollectState) {
    revealHash();
    window.addEventListener("hashchange", revealHash);
  }
}
