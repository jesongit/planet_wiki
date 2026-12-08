import { MARKET_MISSING, el, identityKey, initDialog, readHistory, readProfile, toast, type Publisher } from "./market-shared";
import { openShareImage } from "./share-image";

type Profile = Pick<Publisher, "uid" | "starCode"> & { nick?: string };
const accountKey = (profile: Profile) => identityKey({ ...profile, nick: profile.nick ?? "" });
type Item = { itemId: number; updatedAt: number };
type Owner<T> = { profile: Profile; items: T[] };
type SavedPeriod<T> = { period: string; shops: Owner<T>[] };

function sameOwner(a: Profile, b: Profile) {
  if (a.uid && b.uid) return a.uid === b.uid;
  return Boolean(a.starCode && a.starCode.toLowerCase() === b.starCode.toLowerCase());
}

function collectItems<T extends Item>(items: T[]) {
  const latest = new Map<number, T>();
  for (const item of items) {
    if (item.updatedAt >= (latest.get(item.itemId)?.updatedAt ?? -Infinity)) latest.set(item.itemId, item);
  }
  return [...latest.values()];
}

export function initPersonalMarket<T extends Item>(options: {
  dialog: HTMLDialogElement;
  button: HTMLButtonElement;
  shareTitle: string;
  storageKey: string;
  currentPeriod: () => string;
  renderItems: (items: T[], removeItem: (itemId: number) => void) => void;
  shareLines: (items: T[]) => string[];
}) {
  const { dialog, button, storageKey, currentPeriod, renderItems } = options;
  const identity = dialog.querySelector<HTMLDetailsElement>("[data-personal-identity]")!;
  const currentAccount = identity.querySelector<HTMLElement>("[data-personal-current]")!;
  const accountOptions = identity.querySelector<HTMLElement>("[data-personal-options]")!;
  const share = dialog.querySelector<HTMLButtonElement>("[data-personal-share]")!;
  let pending: SavedPeriod<T> | undefined;
  const ownerKey = (owner: Owner<T>) => accountKey(owner.profile);
  let selected = "";

  function read(period: string): SavedPeriod<T> {
    if (pending && pending.period !== period) pending = undefined;
    try {
      const raw = localStorage.getItem(storageKey);
      const stored: SavedPeriod<T> | null = JSON.parse(raw ?? "null");
      if (stored?.period === period && Array.isArray(stored.shops)) {
        if (!pending) return stored;
        const updates = new Map(pending.shops.map((owner) => [ownerKey(owner), owner]));
        for (const owner of stored.shops) {
          const key = ownerKey(owner);
          const update = updates.get(key);
          updates.set(key, update ? { ...update, items: collectItems([...owner.items, ...update.items]) } : owner);
        }
        return { period, shops: [...updates.values()] };
      }
      if (raw !== null && (!stored?.period || stored.period < period)) localStorage.removeItem(storageKey);
    } catch {
      // 无法读取时，继续用当前页面记录。
    }
    return pending ?? { period, shops: [] };
  }

  function current() {
    const saved = readProfile();
    const state = read(currentPeriod());
    const { shops } = state;
    const accounts = new Map<string, Profile>();
    for (const profile of [saved, ...readHistory(), ...shops.map((owner) => owner.profile)]) {
      if (!profile.uid && !profile.starCode) continue;
      const key = accountKey(profile);
      if (!accounts.has(key)) accounts.set(key, profile);
    }
    const profile = accounts.get(selected) ?? accounts.values().next().value ?? saved;
    const items = collectItems(shops.filter((owner) => sameOwner(owner.profile, profile)).flatMap((owner) => owner.items));
    return { state, accounts, profile, items };
  }

  function accountFields({ nick, starCode, uid }: Profile) {
    return [["昵称", nick], ["星空码", starCode], ["UID", uid]].map(([label, value]) => {
      const field = el("span", "market-personal-field");
      field.append(el("strong", undefined, `${label}：`), `${value || MARKET_MISSING} `);
      return field;
    });
  }

  function render() {
    const { accounts, profile, items } = current();
    currentAccount.replaceChildren(...accountFields(profile));
    accountOptions.replaceChildren(...[...accounts].map(([key, account]) => {
      const option = el("button");
      option.type = "button";
      option.setAttribute("aria-pressed", String(key === accountKey(profile)));
      option.append(...accountFields(account));
      option.addEventListener("click", () => {
        selected = key;
        identity.open = false;
        render();
        currentAccount.focus();
      });
      return option;
    }));
    if (!accounts.size) accountOptions.append(el("span", "market-personal-field", "暂无可切换的账号"));
    renderItems(items, removeItem);
  }

  function removeItem(itemId: number) {
    const { state, profile } = current();
    const shops = state.shops.map((owner) => sameOwner(owner.profile, profile)
      ? { ...owner, items: owner.items.filter((item) => item.itemId !== itemId) }
      : owner);
    try {
      localStorage.setItem(storageKey, JSON.stringify({ ...state, shops }));
      pending = undefined;
    } catch {
      toast("无法更新本地商品记录，请稍后重试");
      return;
    }
    render();
    currentAccount.focus();
  }

  function syncPeriod() {
    if (dialog.open) render();
    else read(currentPeriod());
  }

  initDialog({ dialog, openButton: button, onOpen: render, onClosed: () => { identity.open = false; } });
  button.hidden = false;
  identity.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && identity.open) {
      event.preventDefault();
      identity.open = false;
      currentAccount.focus();
    }
  });
  dialog.addEventListener("click", (event) => {
    if (identity.open && !identity.contains(event.target as Node)) identity.open = false;
  });
  share.addEventListener("click", () => {
    render();
    const { profile, items } = current();
    const panel = dialog.querySelector<HTMLElement>(".journal-panel")!.cloneNode(true) as HTMLElement;
    panel.classList.add("share-image-personal");
    panel.querySelector(".journal-panel-hint")?.remove();
    panel.querySelector("[data-personal-options]")?.remove();
    panel.querySelectorAll("button").forEach((button) => button.remove());
    const content = dialog.closest("[data-market-page]")!.cloneNode(false) as HTMLElement;
    content.append(panel);
    void openShareImage({
      title: options.shareTitle,
      content,
      lines: [accountFields(profile).map((field) => field.textContent.trim()).join("  "), ...options.shareLines(items)],
    });
  });
  window.addEventListener("pageshow", syncPeriod);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) syncPeriod(); });
  window.addEventListener("storage", () => { if (dialog.open) render(); });
  syncPeriod();

  return {
    syncPeriod,
    record(post: { period: string; profile: Publisher }, items: T[]) {
      const period = currentPeriod();
      if (post.period !== period) return;
      const { uid, starCode, nick } = post.profile;
      const state = read(period);
      const key = identityKey(post.profile);
      const previous = state.shops.find((owner) => ownerKey(owner) === key);
      const next = { profile: { uid, starCode, nick }, items: collectItems([...(previous?.items ?? []), ...items]) };
      const value = { period, shops: [...state.shops.filter((owner) => owner !== previous), next] };
      try {
        localStorage.setItem(storageKey, JSON.stringify(value));
        pending = undefined;
      } catch {
        pending = value;
      }
      if (dialog.open) render();
    },
  };
}
