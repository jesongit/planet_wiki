import type { Publisher } from "../../../../functions/_lib/types.ts";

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
