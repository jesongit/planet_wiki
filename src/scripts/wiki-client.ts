import "./images";
import { all, collected, state, toast, reload } from "./journal";
import { getLocalTimeContext } from "./filters";
import { materials, backup } from "./panels";
import { catalogCards, entryAction, refreshEntryActions } from "./entry-actions";
import { search } from "./search";
import { effectiveCreatureStar } from "../lib/journal-backup";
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
    const level = effectiveCreatureStar(true, state.creatureStars[id]);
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

  function badge(id: string, n: number) {
    const node = document.getElementById(id);
    if (!node) return;
    node.textContent = String(n);
    node.hidden = !n;
    node.parentElement?.setAttribute("aria-label", `${node.parentElement.title} · ${n}`);
  }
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

  const open = document.querySelector<HTMLDialogElement>("dialog[data-panel][open]");
  if (open?.dataset.panel === "materials") draw(open);
}

function draw(dialog: HTMLDialogElement, initialQuery = "") {
  const root = dialog.querySelector<HTMLElement>("[data-panel-content]")!;
  switch (dialog.dataset.panel) {
    case "search":
      search(root, initialQuery);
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

const menus = all<HTMLDetailsElement>(".nav-drop-wrap");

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
  if (!btn) return;
  if (btn.hasAttribute("data-close")) {
    btn.closest("dialog")!.close();
    return;
  }
  const action = btn.dataset.action;
  if (!action) return;
  const entry = btn.closest<HTMLElement>("[data-entry-actions]");
  if (entry) {
    // 标记后筛选可能移除卡片，仍按点击发生时的事件路径判断归属。
    if (!catalogCards || !event.composedPath().includes(catalogCards)) entryAction(entry, btn);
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
  } else if (["search", "materials", "backup"].includes(action)) openPanel(action);
});

document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    if (!document.querySelector('dialog[data-panel="backup-confirm"][open]')) openPanel("search");
  }
  if (e.key === "Escape") menus.forEach((menu) => (menu.open = false));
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

// Live activity statuses
const actStatuses = all("[data-activity-status]");
function updateActivities() {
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
}
updateActivities();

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
