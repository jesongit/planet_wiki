import { all, collected, quantity, save, state, toast } from "./journal";

export function pressed(button: HTMLElement | undefined, value: boolean, label: string, text?: string) {
  if (!button) return;
  if (text !== undefined && button.textContent !== text) button.textContent = text;
  button.setAttribute("aria-pressed", String(value));
  button.title = label;
  button.setAttribute("aria-label", label);
}

export function refreshEntryActions(root: ParentNode = document, skipHidden = false) {
  const selector = skipHidden ? "article:not([hidden]) [data-entry-actions]" : "[data-entry-actions]";
  for (const entry of all(selector, root)) {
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
}

export function toggleCollection(kind: string, id: string) {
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

export function entryAction(entry: HTMLElement, action: string) {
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

export const catalogCards = document.querySelector<HTMLElement>("[data-catalog-cards]");

export function initCatalogActions() {
  if (!catalogCards) return;

  const sync = () => refreshEntryActions(catalogCards, true);
  document.addEventListener("journalchange", sync);
  document.addEventListener("catalogpagechange", sync);
  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>("button[data-action]");
    const entry = button?.closest<HTMLElement>("[data-entry-actions]");
    if (entry && catalogCards.contains(entry)) entryAction(entry, button!.dataset.action!);
  });
  sync();
}
