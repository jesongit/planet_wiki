import "./images";
import { all, collected, state, toast, copy, save, reload } from "./journal";
import { getLocalTimeContext } from "./filters";
import { wishlist, materials, backup, quantity } from "./panels";
import { search } from "./search";

const entries = all("[data-entry-actions]");
function showTheme() {
  const icon = document.documentElement.dataset.theme === "night" ? "☾" : "☀";
  for (const el of all<HTMLElement>(".theme-icon")) el.textContent = icon;
}
showTheme();

function pressed(button: HTMLElement | undefined, value: boolean, label: string, text?: string) {
  if (!button) return;
  if (text !== undefined && button.textContent !== text) button.textContent = text;
  button.setAttribute("aria-pressed", String(value));
  button.title = label;
  button.setAttribute("aria-label", label);
}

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

// Homepage collection dashboard meters
const dashMeters = all("[data-collection-dashboard] [data-progress]").map((node) => ({
  node,
  valEl: node.querySelector<HTMLElement>("[data-progress-val]"),
  fillEl: node.querySelector<HTMLElement>("[data-progress-fill]"),
  ringEl: node.querySelector<HTMLElement>("[data-progress-ring]") || undefined,
  pctEl: node.querySelector<HTMLElement>("[data-progress-pct]") || undefined,
  total: Number(node.dataset.total) || 1,
  valid: node.dataset.ids ? new Set(node.dataset.ids.split(",")) : undefined,
}));

// Subpage progress cards
const pageMeters = all("[data-page-progress]").map((node) => ({
  node,
  kind: node.dataset.pageProgress!,
  label: node.dataset.label || "收集进度",
  total: Number(node.dataset.total) || 1,
  valid: node.dataset.ids ? new Set(node.dataset.ids.split(",")) : undefined,
  textEl: node.querySelector<HTMLElement>("[data-progress-text]"),
  pctEl: node.querySelector<HTMLElement>("[data-progress-pct]"),
  fillEl: node.querySelector<HTMLElement>("[data-progress-fill]"),
}));

function countFor(kind: string, valid?: Set<string>) {
  const ids = state.collected[kind] || [];
  return valid ? ids.filter((id) => valid.has(id)).length : ids.length;
}

function refresh() {
  for (const entry of entries) {
    const { kind, id } = entry.dataset;
    const has = collected(kind!, id!);

    if (entry.hasAttribute("data-tier-mode")) {
      const btn = entry.querySelector<HTMLButtonElement>("button");
      const label = entry.dataset.tierLabel || "";
      pressed(btn || undefined, has, label, has ? `✓ ${label}` : label);
      btn?.classList.toggle("done", has);
      entry.hidden = false;
      continue;
    }

    if (entry.hasAttribute("data-variant-mode")) {
      const btn = entry.querySelector<HTMLButtonElement>("button");
      const name = entry.dataset.entryName || "";
      pressed(btn || undefined, has, has ? `${name} · 已收集（点击取消）` : `${name}（点击标记已收集）`);
      btn?.classList.toggle("is-collected", has);
      entry.hidden = false;
      continue;
    }

    const wished = state.wishlist.some((w) => w.kind === kind && w.id === id);
    const collect = entry.querySelector<HTMLButtonElement>('[data-action="collect"]') || undefined;
    const wish = entry.querySelector<HTMLButtonElement>('[data-action="wishlist"]') || undefined;
    const craft = entry.querySelector<HTMLButtonElement>('[data-action="materials"]') || undefined;

    pressed(collect, has, has ? "已收集（点击取消）" : "标记已收集");
    pressed(wish, wished, wished ? "已在心愿单（点击移出）" : "加入心愿单");
    if (craft) {
      const qty = state.craftBag[id!] || 0;
      const qtyEl = craft.querySelector<HTMLElement>("[data-craft-qty]");
      if (qtyEl) {
        qtyEl.textContent = qty ? String(qty) : "";
        qtyEl.hidden = !qty;
      }
      pressed(craft, qty > 0, qty ? `已在制作材料清单 ×${qty}（点击再加一件）` : "加入制作材料清单");
    }
    entry.hidden = false;
  }

  for (const btn of all<HTMLButtonElement>('[data-action="redeem"]')) {
    const has = collected("codes", btn.dataset.code!);
    pressed(btn, has, has ? "已兑换" : "标记已兑换", has ? "✓ 已兑换" : "标记已兑换");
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
      const n = Math.min(m.total, countFor(m.node.dataset.progress!, m.valid));
      const pct = m.total ? Math.round((n / m.total) * 100) : 0;
      grandDone += n;
      grandTotal += m.total;
      if (m.valEl) m.valEl.textContent = `${n}/${m.total} (${pct}%)`;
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
    const n = Math.min(m.total, countFor(m.kind, m.valid));
    const pct = m.total ? Math.round((n / m.total) * 100) : 0;
    if (m.textEl) m.textEl.textContent = `${m.label}：${n} / ${m.total}`;
    if (m.pctEl) m.pctEl.textContent = `${pct}%`;
    if (m.fillEl) m.fillEl.style.width = `${pct}%`;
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

function toggleCollection(kind: string, id: string) {
  const ids = state.collected[kind] || [];
  const had = ids.includes(id);
  state.collected[kind] = had ? ids.filter((i) => i !== id) : [...ids, id];
  const saved = save("collected");
  toast(
    saved
      ? had
        ? "已取消标记"
        : kind === "codes"
          ? "已标记兑换"
          : "已记录收集进度"
      : "本次已记录，浏览器无法保存进度",
  );
}

function parseTierNum(id: string): number {
  const m = id.match(/-(\d+)$/);
  return m ? Number(m[1]) : 0;
}

function toggleAchievementTier(entry: HTMLElement, id: string) {
  const clickedTier = parseTierNum(id);
  const card = entry.closest("article");
  const siblingIds = card
    ? all<HTMLElement>('[data-entry-actions][data-kind="achievement-tiers"]', card)
        .map((node) => node.dataset.id || "")
        .filter(Boolean)
    : [id];

  const current = new Set(state.collected["achievement-tiers"] || []);
  const had = current.has(id);

  if (had) {
    for (const sid of siblingIds) {
      if (parseTierNum(sid) >= clickedTier) current.delete(sid);
    }
  } else {
    for (const sid of siblingIds) {
      if (parseTierNum(sid) <= clickedTier) current.add(sid);
    }
  }

  state.collected["achievement-tiers"] = [...current];
  const saved = save("collected");
  const multi = siblingIds.length > 1;
  toast(
    saved
      ? had
        ? multi && siblingIds.some((sid) => parseTierNum(sid) > clickedTier)
          ? "已取消该档及更高档位"
          : "已取消标记"
        : multi && siblingIds.some((sid) => parseTierNum(sid) < clickedTier)
          ? "已记录该档及前置档位"
          : "已记录收集进度"
      : "本次已记录，浏览器无法保存进度",
  );
}

function entryAction(entry: HTMLElement, action: string) {
  const { kind, id } = entry.dataset as { kind: string; id: string };
  if (action === "collect") {
    if (kind === "achievement-tiers") return toggleAchievementTier(entry, id);
    return toggleCollection(kind, id);
  }
  if (action === "materials") {
    toast(
      quantity(id, (state.craftBag[id] || 0) + 1)
        ? "已加入制作材料清单"
        : "已加入本次清单，浏览器无法保存",
    );
    return;
  }
  if (action !== "wishlist") return;
  const index = state.wishlist.findIndex((w) => w.kind === kind && w.id === id);
  if (index >= 0) state.wishlist.splice(index, 1);
  else {
    const card = entry.closest("article");
    const name =
      entry.closest<HTMLElement>("[data-entry-name]")?.dataset.entryName ||
      card?.querySelector(".card-heading strong")?.textContent ||
      document.querySelector("h1")?.textContent ||
      "";
    const sub = card?.querySelector(".tag, .card-sub, p")?.textContent?.trim() || "";
    const icon = card?.querySelector("img")?.getAttribute("src") || "";
    // 只保留对获取有帮助的信息：地点、天气、季节、时段、捕捉方式、来源等
    const SKIP = /^(全天|全年|任意|任意天气|任意时段|全年四季|—|周期未明文|获取方式待确认)$/;
    // 分类/难度类标签对获取没帮助，不收
    const CATEGORY = /^(常规|稀有|传说|普通|简单|一般|饮品|汤品|菜品|小吃|饮品与汤品|主食|菜品与主食|工具台|工具|装饰|座椅|表面装饰|地面装饰|墙面装饰)$/;
    const tags = [...new Set(
      [...card?.querySelectorAll<HTMLElement>(".card-meta .tag") ?? []]
        .filter((t) => !(t instanceof HTMLAnchorElement) || t.classList.contains("source-pill"))
        .map((t, i) => ({
          text: t.textContent?.trim() || "",
          isSpan: t.tagName === "SPAN",
          i,
          // 还原卡片标签的配色（tag-gold / tag-green / tag-blue / tag-purple / tag-red 等）
          color: [...t.classList].find((c) => /^tag-(gold|yellow|green|blue|purple|pink|red|gray)$/.test(c)) || "",
        }))
        .filter((t) => t.text && !SKIP.test(t.text) && !(t.isSpan && t.i === 0 && CATEGORY.test(t.text)))
        .map((t) => t.text + (t.color ? "\u0000" + t.color : "")),
    )].slice(0, 4);
    const tagTexts = tags.map((s) => s.split("\u0000")[0]);
    const tagColors = tags.map((s) => s.split("\u0000")[1] || "");
    const href =
      card?.querySelector("a.card-heading")?.getAttribute("href") ||
      location.pathname +
        "#" +
        (card?.id && !entry.closest("[data-entry-name]") ? card.id : entry.id);
    state.wishlist.push({ kind, id, name, sub, href, icon, tags: tagTexts, tagColors });
  }
  toast(
    save("wishlist")
      ? index >= 0
        ? "已移出心愿单"
        : "已加入心愿单"
      : "本次心愿单已更新，浏览器无法保存",
  );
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
    entryAction(entry, action);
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
    openPanel("search");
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

// Homepage redeem code region tabs
const codeRegionTabs = document.querySelector<HTMLElement>("[data-code-region-tabs]");
const homeCodesGrid = document.querySelector<HTMLElement>("[data-home-codes-grid]");
if (codeRegionTabs && homeCodesGrid) {
  const tabs = all<HTMLButtonElement>("[data-region-tab]", codeRegionTabs);
  const tickets = all<HTMLElement>("[data-code-region]", homeCodesGrid);
  const guides = all<HTMLElement>("[data-redeem-guide-region]");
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
  };
  tabs.forEach((t) =>
    t.addEventListener("click", () => filterRegion(t.dataset.regionTab || "国服")),
  );
  filterRegion("国服");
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
