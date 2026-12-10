import { ref } from "vue";

type Theme = "day" | "night";
const key = "pp_wiki_theme";
export const theme = ref<Theme>("day");

export function loadTheme() {
  let saved: string;
  // #ifdef H5
  try { saved = localStorage.getItem(key) ?? ""; } catch { saved = ""; }
  // #endif
  // #ifndef H5
  saved = uni.getStorageSync(key);
  // #endif
  applyTheme(saved === "night" || saved === "dark" ? "night" : "day");
}

function applyTheme(value: Theme) {
  theme.value = value;
  // #ifdef H5
  document.documentElement.dataset.theme = value;
  // #endif
}

export function toggleTheme() {
  const value = theme.value === "night" ? "day" : "night";
  // #ifdef H5
  try { localStorage.setItem(key, value); } catch {}
  // #endif
  // #ifndef H5
  uni.setStorageSync(key, value);
  // #endif
  applyTheme(value);
}
