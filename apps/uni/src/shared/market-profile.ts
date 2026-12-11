import type { MarketChannel, Publisher } from "../../../../functions/_lib/types.ts";

const key = "pp_wiki_market_profile";
const empty: Publisher = { nick: "", starCode: "", uid: "" };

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
  shops: { profile: Publisher; items: PersonalMarketItem[] }[];
}
const personalKeys = { crops: "planet:market:crops:my-quotes", shop: "planet:market:shop:my-items" } as const;

export function readPersonalMarket(channel: MarketChannel, period: string): PersonalMarket {
  const key = personalKeys[channel];
  try {
    let saved: PersonalMarket | null;
    // #ifdef H5
    saved = JSON.parse(localStorage.getItem(key) ?? "null");
    // #endif
    // #ifndef H5
    saved = uni.getStorageSync(key) || null;
    // #endif
    if (saved?.period === period) return saved;
  } catch {
    // 损坏或禁用的本地存储不影响榜单。
  }
  return { period, shops: [] };
}

export function savePersonalMarket(channel: MarketChannel, personal: PersonalMarket) {
  // #ifdef H5
  localStorage.setItem(personalKeys[channel], JSON.stringify(personal));
  // #endif
  // #ifndef H5
  uni.setStorageSync(personalKeys[channel], personal);
  // #endif
}

// #ifndef H5
export function copyCode(data: string) {
  uni.setClipboardData({ data });
}
// #endif
