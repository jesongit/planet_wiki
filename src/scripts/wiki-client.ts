import "./images";
import { all, collected, state, toast, copy, reload } from "./journal";
import { getLocalTimeContext } from "./filters";
import { wishlist, materials, backup } from "./panels";
import { catalogCards, entryAction, pressed, refreshEntryActions, toggleCollection } from "./entry-actions";
import { search } from "./search";
import { sortCodes } from "../lib/redeem-codes";
import { SITE_NAME } from "../lib/site";
import { importFromAddress } from "./journal-import";

function showTheme() {
  const icon = document.documentElement.dataset.theme === "night" ? "☾" : "☀";
  for (const el of all<HTMLElement>(".theme-icon")) el.textContent = icon;
}
showTheme();

function formatDurationDiff(targetMs: number, nowMs: number) {
  const diff = Math.max(0, targetMs - nowMs);
  const totalMins = Math.floor(diff / 60000);
  const days = Math.floor(totalMins / 1440);
  const hours = Math.floor((totalMins % 1440) / 60);
  const mins = totalMins % 60;
  if (days > 0) return `${days}天${hours}小时`;
  if (hours > 0) return `${hours}小时${mins}分`;
  return `${Math.max(1, mins)}分钟`;
}

type ProgressAlias = [id: number, sourceKind: string, sourceId: number];
const progressAliases = (node: HTMLElement): ProgressAlias[] | undefined =>
  node.dataset.progressAliases ? JSON.parse(node.dataset.progressAliases) : undefined;

function collectionScore(node: HTMLElement) {
  const meter = node.querySelector<HTMLElement>("[data-collection-scores]");
  if (!meter) return;
  return {
    points: JSON.parse(meter.dataset.collectionScores!) as Record<string, number | number[]>,
    value: meter.querySelector<HTMLElement>("[data-collection-score]")!,
  };
}

function refreshScore(score: ReturnType<typeof collectionScore>, marked: string[]) {
  if (!score) return;
  const points = marked.reduce((sum, id) => {
    const configured = score.points[id];
    const level = state.creatureStars[id] ?? 0;
    return sum + (Array.isArray(configured) ? configured[level - 1] ?? 0 : configured ?? 0);
  }, 0);
  const text = points.toLocaleString("zh-CN");
  if (score.value.textContent !== text) score.value.textContent = text;
}

// Homepage collection dashboard meters
const dashMeters = all("[data-collection-dashboard] [data-progress]").map((node) => ({
  node,
  valEl: node.querySelector<HTMLElement>("[data-progress-val]"),
  score: collectionScore(node),
  fillEl: node.querySelector<HTMLElement>("[data-progress-fill]"),
  ringEl: node.querySelector<HTMLElement>("[data-progress-ring]") || undefined,
  pctEl: node.querySelector<HTMLElement>("[data-progress-pct]") || undefined,
  total: Number(node.dataset.total) || 1,
  valid: node.dataset.ids ? new Set(node.dataset.ids.split(",")) : undefined,
  aliases: progressAliases(node),
}));

// Subpage progress cards
const pageMeters = all("[data-page-progress]").map((node) => ({
  node,
  kind: node.dataset.pageProgress!,
  label: node.dataset.label || "标记进度",
  total: Number(node.dataset.total) || 1,
  valid: node.dataset.ids ? new Set(node.dataset.ids.split(",")) : undefined,
  aliases: progressAliases(node),
  textEl: node.querySelector<HTMLElement>("[data-progress-text]"),
  pctEl: node.querySelector<HTMLElement>("[data-progress-pct]"),
  fillEl: node.querySelector<HTMLElement>("[data-progress-fill]"),
}));

// 图鉴入口按钮区（CodexHub）
const hubMeters = all("[data-hub-progress]").map((node) => ({
  node,
  kind: node.dataset.hubProgress!,
  total: Number(node.dataset.total) || 0,
  valid: node.dataset.ids ? new Set(node.dataset.ids.split(",")) : undefined,
  aliases: progressAliases(node),
  countEl: node.querySelector<HTMLElement>("[data-hub-count]"),
  score: collectionScore(node),
  fillEl: node.querySelector<HTMLElement>("[data-hub-fill]"),
}));

function markedIds(kind: string, valid?: Set<string>, aliases?: ProgressAlias[]) {
  const ids = state.collected[kind] || [];
  const marked = valid ? ids.filter((id) => valid.has(id)) : ids;
  if (!aliases) return marked;
  const done = new Set(marked);
  for (const [id, sourceKind, sourceId] of aliases) {
    if (collected(sourceKind, String(sourceId))) done.add(String(id));
  }
  return [...done];
}

function refresh() {
  if (!catalogCards) refreshEntryActions();

  for (const btn of all<HTMLButtonElement>('[data-action="redeem"]')) {
    const has = collected("codes", btn.dataset.code!);
    // 首页紧凑票的图标按钮不含文字：不传 text，避免覆盖对勾 svg（仅切 aria-pressed / title）
    const ticket = btn.closest<HTMLElement>("[data-code-redeem-ticket]");
    pressed(btn, has, has ? "已兑换（点击取消）" : "标记已兑换", ticket ? undefined : has ? "✓ 已兑换" : "标记已兑换");
    // 首页紧凑票：整票呈现已兑换状态（变淡 + 删除线）
    if (ticket) ticket.classList.toggle("is-redeemed", has);
  }

  // 区服页签「国服 (已兑换/总数)」：未兑换任何一张时只显示总数
  for (const el of all<HTMLElement>("[data-region-redeem-count]")) {
    const grid = el.closest<HTMLElement>("[data-home-codes-grid]");
    const region = el.dataset.regionRedeemCount;
    if (!grid || !region) continue;
    const list = all<HTMLElement>("[data-code-region]", grid).filter((t) => t.dataset.codeRegion === region);
    const done = list.filter((t) => collected("codes", t.dataset.code!)).length;
    el.textContent = done ? `${done}/${list.length}` : String(list.length);
  }

  function badge(id: string, n: number) {
    const node = document.getElementById(id);
    if (!node) return;
    node.textContent = String(n);
    node.hidden = !n;
    node.parentElement?.setAttribute("aria-label", `${node.parentElement.title} · ${n}`);
  }
  badge("wishlistCount", state.wishlist.length);
  badge(
    "craftBagCount",
    Object.values(state.craftBag).reduce((a, b) => a + b, 0),
  );
  const sync = (selector: string, n: number) => {
    for (const node of all<HTMLElement>(selector)) {
      node.textContent = String(n);
      node.hidden = !n;
    }
  };
  sync("[data-wishlist-count]", state.wishlist.length);
  sync(
    "[data-craftbag-count]",
    Object.values(state.craftBag).reduce((a, b) => a + b, 0),
  );

  // Update homepage dashboard
  if (dashMeters.length) {
    let grandDone = 0;
    let grandTotal = 0;
    for (const m of dashMeters) {
      const marked = markedIds(m.node.dataset.progress!, m.valid, m.aliases);
      const n = Math.min(m.total, marked.length);
      const pct = m.total ? Math.round((n / m.total) * 100) : 0;
      grandDone += n;
      grandTotal += m.total;
      if (m.valEl) m.valEl.textContent = m.score ? `${n}/${m.total}` : `${n}/${m.total} (${pct}%)`;
      refreshScore(m.score, marked);
      if (m.fillEl) m.fillEl.style.width = `${pct}%`;
      m.ringEl?.style.setProperty("--p", `${pct}%`);
      if (m.pctEl) m.pctEl.textContent = `${pct}%`;
    }
    const grandEl = document.querySelector<HTMLElement>("[data-grand-progress]");
    if (grandEl && grandTotal) {
      const grandPct = Math.round((grandDone / grandTotal) * 100);
      grandEl.textContent = `总进度 ${grandPct}% · ${grandDone} / ${grandTotal}`;
    }
  }

  // Update subpage progress bars
  for (const m of pageMeters) {
    const n = Math.min(m.total, markedIds(m.kind, m.valid, m.aliases).length);
    const pct = m.total ? Math.round((n / m.total) * 100) : 0;
    if (m.textEl) m.textEl.textContent = `${m.label}：${n} / ${m.total}`;
    if (m.pctEl) m.pctEl.textContent = `${pct}%`;
    if (m.fillEl) m.fillEl.style.width = `${pct}%`;
  }

  // Update codex hub buttons
  for (const m of hubMeters) {
    const marked = markedIds(m.kind, m.valid, m.aliases);
    const n = Math.min(m.total, marked.length);
    const pct = m.total ? Math.round((n / m.total) * 100) : 0;
    if (m.countEl) m.countEl.textContent = `${n}/${m.total}`;
    refreshScore(m.score, marked);
    if (m.fillEl) {
      m.fillEl.style.width = `${pct}%`;
      m.node.classList.toggle("is-complete", n >= m.total && m.total > 0);
    }
  }

  // Update per-crop card progress
  for (const cropCard of all("[data-crop-card]")) {
    const ids = (cropCard.dataset.cropIds || "").split(",").filter(Boolean);
    const total = ids.length || Number(cropCard.dataset.cropTotal) || 1;
    const done = ids.filter((id) => collected("crop-variants", id)).length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    const countEl = cropCard.querySelector<HTMLElement>("[data-crop-count]");
    const fillEl = cropCard.querySelector<HTMLElement>("[data-crop-fill]");
    if (countEl) {
      countEl.textContent = `已收 ${done} / ${total}`;
      countEl.className = done >= total ? "tag tag-xs tag-green" : "tag tag-xs tag-gold";
    }
    if (fillEl) fillEl.style.width = `${pct}%`;
  }

  const open = document.querySelector<HTMLDialogElement>("dialog[data-panel][open]");
  if (open?.dataset.panel === "materials" || open?.dataset.panel === "wishlist") draw(open);
}

function draw(dialog: HTMLDialogElement, initialQuery = "") {
  const root = dialog.querySelector<HTMLElement>("[data-panel-content]")!;
  switch (dialog.dataset.panel) {
    case "search":
      search(root, initialQuery);
      break;
    case "wishlist":
      wishlist(root);
      break;
    case "materials":
      if (!root.childElementCount) root.textContent = "正在读取材料…";
      materials(root).catch(() => {
        root.textContent = "无法加载家具材料，请重新打开清单重试。";
      });
      break;
    case "backup":
      backup(root);
      break;
  }
}

function openPanel(name: string, initialQuery = "") {
  const dialog = document.querySelector<HTMLDialogElement>(`dialog[data-panel="${name}"]`)!;
  document.querySelector<HTMLDialogElement>("dialog[open]")?.close();
  dialog.showModal();
  draw(dialog, initialQuery);
}

// Lightbox modal for images
const lightboxDialog = document.querySelector<HTMLDialogElement>("dialog[data-lightbox]");
const lightboxImg = lightboxDialog?.querySelector<HTMLImageElement>("[data-lightbox-img]");
const lightboxCap = lightboxDialog?.querySelector<HTMLElement>("[data-lightbox-caption]");

function openLightbox(src: string, alt: string) {
  if (!lightboxDialog || !lightboxImg) return;
  document.querySelector<HTMLDialogElement>("dialog[open]")?.close();
  lightboxImg.src = src;
  lightboxImg.alt = alt;
  if (lightboxCap) {
    lightboxCap.textContent = alt;
    lightboxCap.hidden = !alt;
  }
  lightboxDialog.showModal();
}

const menus = all<HTMLDetailsElement>(".nav-drop-wrap, [data-mobile-menu]");

document.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const target = event.target;
  for (const menu of menus) if (!menu.contains(target) || target.closest("a")) menu.open = false;

  if (target instanceof HTMLDialogElement) {
    target.close();
    return;
  }
  if (target.hasAttribute("data-lightbox-backdrop")) {
    lightboxDialog?.close();
    return;
  }

  const lbTrigger = target.closest<HTMLElement>("[data-lightbox-src]");
  if (lbTrigger) {
    openLightbox(lbTrigger.dataset.lightboxSrc!, lbTrigger.dataset.lightboxAlt || "");
    return;
  }

  const link = target.closest("a");
  if (link) link.closest("dialog")?.close();

  const quickBtn = target.closest<HTMLButtonElement>("[data-quick-search]");
  if (quickBtn) {
    openPanel("search", quickBtn.dataset.quickSearch || "");
    return;
  }

  const btn = target.closest<HTMLButtonElement>("button");
  if (!btn) {
    const copyCard = target.closest<HTMLElement>("[data-copy-code]");
    if (copyCard && !target.closest("a")) {
      void copy(copyCard.dataset.copyCode!);
    }
    return;
  }
  if (btn.hasAttribute("data-close")) {
    btn.closest("dialog")!.close();
    return;
  }
  const action = btn.dataset.action;
  if (!action) return;
  const entry = btn.closest<HTMLElement>("[data-entry-actions]");
  if (entry) {
    if (!catalogCards?.contains(entry)) entryAction(entry, action);
    return;
  }
  if (action === "theme") {
    const html = document.documentElement;
    html.dataset.theme = html.dataset.theme === "night" ? "day" : "night";
    showTheme();
    try {
      localStorage.setItem("pp_wiki_theme", html.dataset.theme);
    } catch {
      toast("当前主题仅在本页生效");
    }
  } else if (action === "copy-code") void copy(btn.dataset.code!);
  else if (action === "redeem") toggleCollection("codes", btn.dataset.code!);
  else if (["search", "wishlist", "materials", "backup"].includes(action)) openPanel(action);
});

document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    if (!document.querySelector('dialog[data-panel="backup-confirm"][open]')) openPanel("search");
  }
  if (e.key === "Escape") menus.forEach((menu) => (menu.open = false));
  if ((e.key === "Enter" || e.key === " ") && e.target instanceof HTMLElement && e.target.hasAttribute("data-copy-code")) {
    e.preventDefault();
    void copy(e.target.dataset.copyCode!);
  }
});

// Homepage live clock: journal left-page strip
const liveTimeEl = document.querySelector<HTMLElement>("[data-live-clock-time]");
const livePeriodEl = document.querySelector<HTMLElement>("[data-live-clock-period]");
const liveSeasonEl = document.querySelector<HTMLElement>("[data-live-clock-season]");
function renderLiveClock() {
  const ctx = getLocalTimeContext();
  if (liveTimeEl) liveTimeEl.textContent = ctx.hhmm;
  if (livePeriodEl) livePeriodEl.textContent = ctx.period;
  if (liveSeasonEl) liveSeasonEl.textContent = ctx.season;
}
if (liveTimeEl) {
  renderLiveClock();
  setInterval(renderLiveClock, 30000);
}

// Homepage season chapter auto-carousel
const carousel = document.querySelector<HTMLElement>("[data-season-carousel]");
if (carousel && carousel.dataset.chapters) {
  try {
    const chapters = JSON.parse(carousel.dataset.chapters) as Array<{
      title: string;
      volume: string;
      taskCount: number;
      summary: string;
      cover: string;
      coverSrcset?: string;
      href: string;
    }>;
    let idx = 0;
    const imgEl = carousel.querySelector<HTMLImageElement>("[data-season-img]");
    const linkEl = carousel.querySelector<HTMLAnchorElement>("[data-season-link]");
    const volEl = carousel.querySelector<HTMLElement>("[data-season-vol]");
    const tasksEl = carousel.querySelector<HTMLElement>("[data-season-tasks]");
    const titleEl = carousel.querySelector<HTMLElement>("[data-season-title]");
    const descEl = carousel.querySelector<HTMLElement>("[data-season-desc]");
    const dots = all<HTMLButtonElement>("[data-season-dot]", carousel);

    const paint = (nextIdx: number) => {
      if (!chapters.length) return;
      idx = ((nextIdx % chapters.length) + chapters.length) % chapters.length;
      const ch = chapters[idx];
      if (imgEl) {
        imgEl.srcset = ch.coverSrcset || "";
        imgEl.src = ch.cover;
        imgEl.alt = ch.title;
      }
      if (linkEl) linkEl.href = ch.href;
      if (volEl) volEl.textContent = ch.volume;
      if (tasksEl) tasksEl.textContent = `${ch.taskCount} 步任务`;
      if (titleEl) titleEl.textContent = ch.title;
      if (descEl) descEl.textContent = ch.summary;
      dots.forEach((d, i) => {
        d.classList.toggle("is-active", i === idx);
        d.setAttribute("aria-pressed", String(i === idx));
      });
    };

    carousel.querySelector("[data-season-prev]")?.addEventListener("click", () => paint(idx - 1));
    carousel.querySelector("[data-season-next]")?.addEventListener("click", () => paint(idx + 1));
    dots.forEach((dot) =>
      dot.addEventListener("click", () => paint(Number(dot.dataset.seasonDot || 0))),
    );

    if (chapters.length > 1 && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      let timer = window.setInterval(() => paint(idx + 1), 6500);
      const pause = () => clearInterval(timer);
      const resume = () => {
        clearInterval(timer);
        if (carousel.matches(":hover") || carousel.contains(document.activeElement)) return;
        timer = window.setInterval(() => paint(idx + 1), 6500);
      };
      carousel.addEventListener("mouseenter", pause);
      carousel.addEventListener("mouseleave", resume);
      carousel.addEventListener("focusin", pause);
      carousel.addEventListener("focusout", resume);
    }
  } catch {
    // ignore malformed chapter data
  }
}

// Homepage redeem codes
/**
 * 兑换码排序（复用 src/lib/redeem-codes.ts 的 sortCodes，作用于首页网格的直接子票）：
 *  1) 未兑换且有截止：截止近→远，已过期的在组内最后；
 *  2) 未兑换且截止未知：长期（permanent）在前，未标注在后；
 *  3) 已兑换最后（组内截止近→远，未知在后）。
 * 区服之间保持首次出现顺序；只在顺序确实变化时才移动 DOM。hidden 属性不受影响。
 * 返回重排后的票列表。
 */
function sortCodeTickets(grid: HTMLElement) {
  const tickets = all<HTMLElement>(":scope > [data-code-region]", grid);
  const order = sortCodes(
    tickets.map((t) => ({
      t,
      region: t.dataset.codeRegion || "",
      endTime: t.querySelector<HTMLElement>("[data-code-status]")?.dataset.end,
      validityType: t.querySelector<HTMLElement>("[data-code-status]")?.dataset.validity,
      redeemed: collected("codes", t.dataset.code!),
    })),
  ).map((x) => x.t);
  if (order.every((t, i) => t === tickets[i])) return tickets;
  for (const t of order) grid.append(t);
  return order;
}

const homeCodesGrid = document.querySelector<HTMLElement>("[data-home-codes-grid]");
if (homeCodesGrid) {
  const tabs = all<HTMLButtonElement>("[data-code-region-tabs] [data-region-tab]");
  let tickets = sortCodeTickets(homeCodesGrid);
  const guides = all<HTMLElement>("[data-redeem-guide-region]");
  const shareBtn = document.querySelector<HTMLButtonElement>("button[data-code-share]");
  const GAME_NAME = "星布谷地";

  // 「所有」= 当前页签（区服）下的全部兑换码；分享文本按页签动态生成
  const currentRegion = () =>
    tabs.find((t) => t.classList.contains("is-active"))?.dataset.regionTab || "国服";
  // 分享文本与票的显示顺序（排序后）保持一致
  const syncShareBtn = () => {
    if (!shareBtn) return;
    const region = currentRegion();
    const lines = tickets
      .filter((el) => (tabs.length ? el.dataset.codeRegion === region : true))
      .map((el) => {
        const reward = el.querySelector(".home-cn-code-reward")?.textContent?.trim() || "";
        return `${el.dataset.code || ""}  ${reward}`.trimEnd();
      });
    shareBtn.dataset.code = [
      `${GAME_NAME} ${region} 兑换码`,
      ...lines,
      `更多攻略、图鉴和活动，见${SITE_NAME} https://xbgd.pid.im`,
    ].join("\n");
    const label = `复制当前页签（${region}）的全部兑换码`;
    const suffix = shareBtn.querySelector("[data-code-share-region]");
    if (suffix) suffix.textContent = `（${region}）`;
    if (tabs.length) {
      shareBtn.title = label;
      shareBtn.setAttribute("aria-label", label);
    }
  };

  const fitCodeRows = () => {
    let rows = 0;
    let lastTicket: HTMLElement | undefined;
    for (const ticket of tickets) {
      if (ticket.hidden) continue;
      if (ticket.offsetTop !== lastTicket?.offsetTop && ++rows > 3) break;
      lastTicket = ticket;
    }
    if (lastTicket) {
      // Offset metrics ignore scrolling and hover transforms. Allow for their pixel rounding.
      const height = `${lastTicket.offsetTop + lastTicket.offsetHeight + 1}px`;
      if (homeCodesGrid.style.getPropertyValue("--code-list-height") !== height) {
        homeCodesGrid.style.setProperty("--code-list-height", height);
      }
    }
  };
  const resizeCodes = new ResizeObserver(fitCodeRows);
  resizeCodes.observe(homeCodesGrid);
  tickets.forEach((ticket) => resizeCodes.observe(ticket));
  fitCodeRows();

  const filterRegion = (reg: string) => {
    tabs.forEach((t) => {
      t.classList.toggle("is-active", t.dataset.regionTab === reg);
      t.setAttribute("aria-pressed", String(t.dataset.regionTab === reg));
    });
    tickets.forEach((el) => {
      el.hidden = el.dataset.codeRegion !== reg;
    });
    guides.forEach((el) => {
      el.hidden = el.dataset.redeemGuideRegion !== reg;
    });
    homeCodesGrid.scrollTop = 0;
    fitCodeRows();
    syncShareBtn();
  };
  tabs.forEach((t) =>
    t.addEventListener("click", () => filterRegion(t.dataset.regionTab || "国服")),
  );

  const revealCodeFromHash = () => {
    const ticket = tickets.find((el) => `#${el.id}` === location.hash);
    const region = ticket?.dataset.codeRegion;
    if (!region) return;
    if (ticket.hidden) filterRegion(region);
    ticket.scrollIntoView({ block: "nearest" });
  };
  window.addEventListener("hashchange", revealCodeFromHash);
  document.addEventListener("journalchange", () => {
    // 重新排序后，分享和前三行高度都使用新的卡片顺序。
    tickets = sortCodeTickets(homeCodesGrid);
    syncShareBtn();
    fitCodeRows();
  });
  revealCodeFromHash();
  syncShareBtn();
}

// Homepage portal category filter tabs
const portalTabs = document.querySelector<HTMLElement>("[data-portal-tabs]");
const portalGrid = document.querySelector<HTMLElement>("[data-portal-grid]");
if (portalTabs && portalGrid) {
  const tabs = all<HTMLButtonElement>("[data-portal-filter]", portalTabs);
  const cards = all<HTMLElement>("[data-portal-group]", portalGrid);
  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const f = tab.dataset.portalFilter || "all";
      tabs.forEach((b) => b.classList.toggle("is-active", b === tab));
      cards.forEach((c) => {
        c.hidden = f !== "all" && c.dataset.portalGroup !== f;
      });
    });
  });
}

// Live redeem code statuses
const codeStatuses = all("[data-code-status]");
function updateCodes() {
  const now = Date.now();
  let next = Infinity;
  for (const node of codeStatuses) {
    const start = node.dataset.start ? Date.parse(node.dataset.start) : 0;
    const end = node.dataset.end ? Date.parse(node.dataset.end) : NaN;
    const validity = node.dataset.validity || "";
    let status = "active";
    let label = "进行中";
    if (start && now < start) {
      status = "upcoming";
      label = `${formatDurationDiff(start, now)}后生效`;
    } else if (Number.isFinite(end) && now >= end) {
      status = "ended";
      label = "已过期";
    } else if (Number.isFinite(end)) {
      status = "active";
      label = `进行中 · 剩${formatDurationDiff(end, now)}`;
    } else if (validity === "permanent") {
      status = "active";
      label = "长期有效";
    } else {
      status = "active";
      label = "可兑换";
    }
    node.dataset.codeStatus = status;
    node.textContent = label;
    node.hidden = false;
    for (const date of [start, end]) if (Number.isFinite(date) && date > now) next = Math.min(next, date);
  }
  if (Number.isFinite(next)) setTimeout(updateCodes, Math.min(next - now, 2147483647));
}
all("[data-code-controls]").forEach((n) => {
  n.hidden = false;
});
updateCodes();

// Live activity statuses & Gantt timeline "today" line
const actStatuses = all("[data-activity-status]");
function updateActivitiesAndTimeline() {
  const now = Date.now();
  for (const node of actStatuses) {
    const start = node.dataset.start ? Date.parse(node.dataset.start) : 0;
    const end = node.dataset.end ? Date.parse(node.dataset.end) : NaN;
    const compact = node.hasAttribute("data-compact-status");
    let label = "进行中";
    let cls = "tag-green";
    if (start && now < start) {
      label = compact ? `${formatDurationDiff(start, now)}后开启` : `即将开启 · ${formatDurationDiff(start, now)}后`;
      cls = "tag-blue";
    } else if (Number.isFinite(end) && now >= end) {
      label = "已结束";
      cls = "tag-gray";
    } else if (Number.isFinite(end)) {
      label = compact ? `剩 ${formatDurationDiff(end, now)}` : `进行中 · 距截止 ${formatDurationDiff(end, now)}`;
      cls = "tag-green";
    }
    node.textContent = label;
    node.className = compact ? `tl-bar-status ${cls}` : `tag ${cls}`;
    node.hidden = false;
  }

  for (const board of all("[data-timeline-board]")) {
    const minMs = Number(board.dataset.minMs);
    const maxMs = Number(board.dataset.maxMs);
    const badgeEl = board.querySelector<HTMLElement>("[data-timeline-today-badge]");
    const lineEl = board.querySelector<HTMLElement>("[data-timeline-today-line]");
    const rowsWrap = board.querySelector<HTMLElement>("[data-timeline-rows]");
    if (!Number.isFinite(minMs) || !Number.isFinite(maxMs) || maxMs <= minMs) continue;
    if (now >= minMs && now <= maxMs) {
      const ratio = (now - minMs) / (maxMs - minMs);
      const pct = Math.max(0, Math.min(100, ratio * 100));
      const mmdd = new Intl.DateTimeFormat("zh-CN", {
        timeZone: "Asia/Shanghai", month: "2-digit", day: "2-digit",
      }).format(now).replace("/", ".");
      if (badgeEl) {
        badgeEl.textContent = `今天 · ${mmdd}`;
        badgeEl.style.left = `${pct.toFixed(2)}%`;
        badgeEl.hidden = false;
      }
      if (rowsWrap) rowsWrap.style.setProperty("--today-ratio", ratio.toFixed(4));
      if (lineEl) lineEl.hidden = false;
    }
  }
}
updateActivitiesAndTimeline();

// Guide PC / Touch switcher
const guideControls = document.querySelector<HTMLElement>("[data-guide-controls]");
if (guideControls) {
  const view = (key: string) => {
    all("[data-guide-view]").forEach((n) => {
      n.hidden = n.dataset.guideView !== key;
    });
    all("[data-view]", guideControls).forEach((n) => {
      const active = n.dataset.view === key;
      n.setAttribute("aria-pressed", String(active));
      n.classList.toggle("is-active", active);
    });
  };
  guideControls.hidden = false;
  view(matchMedia("(max-width: 640px)").matches ? "touch" : "pc");
  guideControls.onclick = (e) => {
    const btn = (e.target as Element).closest<HTMLButtonElement>("[data-view]");
    if (btn) view(btn.dataset.view!);
  };
}

// Interactive custom ingredient combination builder on cooking detail pages
for (const builder of all("[data-recipe-builder]")) {
  const cards = all("[data-slot-card]", builder);
  const pillsWrap = builder.querySelector<HTMLElement>("[data-builder-pills]");

  const paintBuilder = () => {
    if (pillsWrap) pillsWrap.replaceChildren();
    for (const card of cards) {
      const qty = card.dataset.qty;
      const select = card.querySelector<HTMLSelectElement>("[data-slot-select]");
      const opt = select?.selectedOptions[0];
      const preview = card.querySelector<HTMLElement>("[data-slot-preview]");
      if (preview) preview.hidden = !opt?.value;
      if (!opt?.value) continue;
      const name = opt.dataset.name || opt.textContent || "";
      const icon = opt.dataset.icon || "";
      const src = opt.dataset.source || "";

      const iconEl = card.querySelector<HTMLImageElement>("[data-preview-icon]");
      const nameEl = card.querySelector<HTMLElement>("[data-preview-name]");
      const srcEl = card.querySelector<HTMLElement>("[data-preview-source]");
      if (iconEl) {
        if (icon) {
          iconEl.src = icon;
          iconEl.hidden = false;
        } else {
          iconEl.hidden = true;
        }
      }
      if (nameEl) nameEl.textContent = `${name} ×${qty}`;
      if (srcEl) srcEl.textContent = src;
      const candidateBadge = card.querySelector<HTMLElement>("[data-preview-candidate]");
      if (candidateBadge) candidateBadge.hidden = !opt.dataset.candidate;

      if (pillsWrap) {
        const pill = document.createElement("span");
        pill.className = "mat-pill";
        if (icon) {
          const img = document.createElement("img");
          img.className = "pill-icon";
          img.src = icon;
          img.alt = "";
          pill.append(img);
        }
        const txt = document.createElement("span");
        txt.textContent = name + " ";
        const strong = document.createElement("strong");
        strong.textContent = `×${qty}`;
        pill.append(txt, strong);
        pillsWrap.append(pill);
      }
    }
  };

  for (const card of cards) {
    card.querySelector<HTMLSelectElement>("[data-slot-select]")?.addEventListener("change", paintBuilder);
  }

  builder.querySelector("[data-builder-random]")?.addEventListener("click", () => {
    for (const card of cards) {
      const select = card.querySelector<HTMLSelectElement>("[data-slot-select]");
      if (select && !select.disabled && select.options.length > 1) {
        const choices = Array.from(select.options).filter((option) => !option.disabled);
        select.value = choices[Math.floor(Math.random() * choices.length)].value;
      }
    }
    paintBuilder();
  });

  builder.querySelector("[data-builder-reset]")?.addEventListener("click", () => {
    for (const card of cards) {
      const select = card.querySelector<HTMLSelectElement>("[data-slot-select]");
      if (select) select.value = select.dataset.defaultId ?? "";
    }
    paintBuilder();
  });

  paintBuilder();
}

document.addEventListener("journalchange", refresh);
window.addEventListener("pageshow", () => {
  reload();
  document.dispatchEvent(new Event("journalchange"));
});
window.addEventListener("storage", () => {
  reload();
  document.dispatchEvent(new Event("journalchange"));
});
refresh();
void importFromAddress();
