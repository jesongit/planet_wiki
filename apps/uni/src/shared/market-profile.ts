import type { MarketChannel, Publisher } from "../../../../functions/_lib/types.ts";
import { journalProfile, journalProfileKey, marketHistoryKey } from '../../../../src/lib/journal-profile.ts';

export const marketProfileKey = "pp_wiki_market_profile";
const key = marketProfileKey;
const empty: Publisher = { nick: "", starCode: "", uid: "" };

function readLocal(name: string): unknown {
  try {
    // #ifdef H5
    return JSON.parse(localStorage.getItem(name) ?? 'null');
    // #endif
    // #ifndef H5
    return uni.getStorageSync(name);
    // #endif
  } catch { return undefined; }
}

export function readJournalProfile() {
  return journalProfile(readLocal(journalProfileKey), readMarketProfile(), readLocal(marketHistoryKey));
}

export function saveJournalProfile({ nick, starCode, uid }: Publisher) {
  try {
    // #ifdef H5
    localStorage.setItem(journalProfileKey, JSON.stringify({ nick, starCode, uid }));
    // #endif
    // #ifndef H5
    uni.setStorageSync(journalProfileKey, { nick, starCode, uid });
    // #endif
    return true;
  } catch { return false; }
}

export function readMarketProfile(): Publisher {
  try {
    let raw: Partial<Publisher>;
    // #ifdef H5
    raw = JSON.parse(localStorage.getItem(key) ?? "{}");
    // #endif
    // #ifndef H5
    raw = uni.getStorageSync(key);
    // #endif
    return {
      nick: typeof raw.nick === "string" ? raw.nick : "",
      starCode: typeof raw.starCode === "string" ? raw.starCode : "",
      uid: typeof raw.uid === "string" ? raw.uid : "",
    };
  } catch {
    return { ...empty };
  }
}

export function saveMarketProfile(profile: Publisher) {
  try {
    // #ifdef H5
    localStorage.setItem(key, JSON.stringify(profile));
    // #endif
    // #ifndef H5
    uni.setStorageSync(key, profile);
    // #endif
  } catch {
    // 存储不可用时保留可编辑的当前名片。
  }
}

export interface PersonalMarketItem {
  itemId: number;
  updatedAt: number;
  name: string;
  icon?: string | null;
  price?: number;
  inside?: boolean;
}
interface PersonalMarket {
  period: string;
  shops: { profile: Publisher; items: PersonalMarketItem[]; removedAt?: Record<number, number> }[];
}
const personalKeys = { crops: "planet:market:crops:my-quotes", shop: "planet:market:shop:my-items" } as const;

function storedMarket(channel: MarketChannel): PersonalMarket | null {
  const key = personalKeys[channel];
  let saved: PersonalMarket | null;
  // #ifdef H5
  const raw = localStorage.getItem(key);
  try { saved = JSON.parse(raw ?? "null"); }
  catch { return null; }
  // #endif
  // #ifndef H5
  saved = uni.getStorageSync(key) || null;
  // #endif
  return saved;
}

export function readPersonalMarket(channel: MarketChannel, period: string): PersonalMarket {
  try {
    const saved = storedMarket(channel);
    if (saved?.period === period && Array.isArray(saved.shops)) return saved;
  } catch {
    // 损坏或禁用的本地存储不影响榜单。
  }
  return { period, shops: [] };
}

export function savePersonalMarket(channel: MarketChannel, personal: PersonalMarket) {
  // 周期键按日期、时段递增。旧页面的删除和迟到的发布响应都不能回退本地周期。
  const stored = storedMarket(channel);
  if (stored && stored.period > personal.period) return false;
  // #ifdef H5
  localStorage.setItem(personalKeys[channel], JSON.stringify(personal));
  // #endif
  // #ifndef H5
  uni.setStorageSync(personalKeys[channel], personal);
  // #endif
  return true;
}

// #ifndef H5
export function copyCode(data: string) {
  uni.setClipboardData({ data });
}
// #endif
