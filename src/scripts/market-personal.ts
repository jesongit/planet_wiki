import { MARKET_MISSING, el, identityKey, initDialog, readHistory, readProfile, toast, type Publisher } from "./market-shared";
import { sharePersonalText } from "../lib/market-share-text";
import { copyShareText } from "./share-text";

type Profile = Pick<Publisher, "uid" | "starCode"> & { nick?: string };
const accountKey = (profile: Profile) => identityKey({ ...profile, nick: profile.nick ?? "" });
type Item = { itemId: number; updatedAt: number };
type Owner<T> = { profile: Profile; items: T[] };
type SavedPeriod<T> = { period: string; shops: Owner<T>[] };

export function sameMarketOwner(a: Profile, b: Profile) {
  if (a.uid && b.uid) return a.uid === b.uid;
  return Boolean(a.starCode && a.starCode.toLowerCase() === b.starCode.toLowerCase());
}

function accountFields({ nick, starCode, uid }: Profile) {
  return [["昵称", nick], ["星空码", starCode], ["UID", uid]].map(([label, value]) => {
    const field = el("span", "market-personal-field");
    field.append(el("strong", undefined, `${label}：`), `${value || MARKET_MISSING} `);
    return field;
  });
}

export function initMarketAccountPicker(dialog: HTMLDialogElement, onChange: () => void) {
  const identity = dialog.querySelector<HTMLDetailsElement>("[data-personal-identity]")!;
  const currentAccount = identity.querySelector<HTMLElement>("[data-personal-current]")!;
  const accountOptions = identity.querySelector<HTMLElement>("[data-personal-options]")!;
  let selected: Profile | undefined;

  function get(owners: Profile[]) {
    const saved = readProfile();
    const accounts = new Map<string, Profile>();
    for (const profile of [saved, ...readHistory(), ...owners, ...(selected ? [selected] : [])]) {
      if (!profile.uid && !profile.starCode) continue;
      const key = accountKey(profile);
      if (!accounts.has(key)) accounts.set(key, profile);
    }
    const current = selected ? accounts.get(accountKey(selected)) : undefined;
    return { accounts, profile: current ?? accounts.values().next().value ?? saved };
  }

  function render({ accounts, profile }: ReturnType<typeof get>) {
    currentAccount.replaceChildren(...accountFields(profile));
    accountOptions.replaceChildren(...[...accounts].map(([key, account]) => {
      const option = el("button");
      option.type = "button";
      option.setAttribute("aria-pressed", String(key === accountKey(profile)));
      option.append(...accountFields(account));
      option.addEventListener("click", () => {
        selected = account;
        identity.open = false;
        onChange();
        currentAccount.focus();
      });
      return option;
    }));
    if (!accounts.size) accountOptions.append(el("span", "market-personal-field", "暂无可切换的账号"));
  }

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
  const close = () => { identity.open = false; };
  return { get, render, close, focus: () => currentAccount.focus() };
}

function collectItems<T extends Item>(items: T[]) {
  const latest = new Map<number, T>();
  for (const item of items) {
    if (item.updatedAt >= (latest.get(item.itemId)?.updatedAt ?? -Infinity)) latest.set(item.itemId, item);
  }
  return [...latest.values()];
}

export function initPersonalMarket<T extends Item & { name: string; price?: number | null; inside?: boolean }>(options: {
  dialog: HTMLDialogElement;
  button: HTMLButtonElement;
  kind: "crops" | "shop";
  storageKey: string;
  currentPeriod: () => string;
  renderItems: (items: T[], removeItem: (itemId: number) => void) => void;
}) {
  const { dialog, button, storageKey, currentPeriod, renderItems } = options;
  const share = dialog.querySelector<HTMLButtonElement>("[data-personal-share]")!;
  let pending: SavedPeriod<T> | undefined;
  let confirmedPeriod = "";
  const ownerKey = (owner: Owner<T>) => accountKey(owner.profile);
  const picker = initMarketAccountPicker(dialog, render);

  function readStored(): SavedPeriod<T> | undefined {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) ?? "null") as SavedPeriod<T> | null;
      if (typeof stored?.period === "string" && Array.isArray(stored.shops)) return stored;
    } catch {
      // 无法读取时，继续用当前页面记录。
    }
  }

  function read(period: string, stored: SavedPeriod<T> | undefined): SavedPeriod<T> {
    const updates = pending?.period === period ? pending : undefined;
    if (stored?.period !== period) return updates ?? { period, shops: [] };
    if (!updates) return stored;
    const owners = new Map(updates.shops.map((owner) => [ownerKey(owner), owner]));
    for (const owner of stored.shops) {
      const key = ownerKey(owner);
      const update = owners.get(key);
      owners.set(key, update ? { ...update, items: collectItems([...owner.items, ...update.items]) } : owner);
    }
    return { period, shops: [...owners.values()] };
  }

  function current() {
    const estimated = currentPeriod();
    const state = read(estimated < confirmedPeriod ? confirmedPeriod : estimated, readStored());
    const selection = picker.get(state.shops.map((owner) => owner.profile));
    const items = collectItems(state.shops.filter((owner) => sameMarketOwner(owner.profile, selection.profile)).flatMap((owner) => owner.items));
    return { state, ...selection, items };
  }

  function render() {
    const selection = current();
    picker.render(selection);
    renderItems(selection.items, removeItem);
  }

  function removeItem(itemId: number) {
    const { state, profile, items } = current();
    if (!items.some((item) => item.itemId === itemId)) return;
    const shops = state.shops.map((owner) => sameMarketOwner(owner.profile, profile)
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
    picker.focus();
  }

  function syncPeriod() {
    if (dialog.open) render();
  }

  function confirmPeriod(period: string) {
    if (!period || period < confirmedPeriod) return;
    confirmedPeriod = period;
    if (pending && pending.period < period) pending = undefined;
    const stored = readStored();
    try {
      if (stored && stored.period < period) localStorage.removeItem(storageKey);
    } catch {
      // 无法清理时，过期记录仍会隐藏。
    }
    syncPeriod();
  }

  initDialog({ dialog, openButton: button, onOpen: render, onClosed: picker.close });
  button.hidden = false;
  share.addEventListener("click", () => {
    render();
    const { profile, items, state } = current();
    const rows = items.map(({ name, price, inside }) => ({ name, price: price ?? undefined, inside }));
    void copyShareText(sharePersonalText(options.kind, profile, rows, state.period), toast);
  });
  window.addEventListener("pageshow", syncPeriod);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) syncPeriod(); });
  window.addEventListener("storage", () => { if (dialog.open) render(); });
  return {
    syncPeriod,
    confirmPeriod,
    record(post: { period: string; profile: Publisher }, items: T[]) {
      const { period } = post;
      const stored = readStored();
      if (!period || period < confirmedPeriod || (stored && stored.period > period)) return;
      // 发布响应也带有服务端时段，跨期时可直接保存。
      confirmedPeriod = period;
      const { uid, starCode, nick } = post.profile;
      const state = read(period, stored);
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
