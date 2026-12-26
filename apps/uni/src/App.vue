<script setup lang="ts">
import { startCatalogSession, checkCatalogUpdate } from './shared/data';
import { onHide, onLaunch, onShow } from "@dcloudio/uni-app";
import { reloadJournal } from "./shared/journal";
import { loadTheme } from "./shared/theme";

// #ifndef H5
import { trackCatalogs } from './shared/preload';
import { performanceSnapshot } from './shared/performance';
// #endif

import { returnHome, setUpdateVisible, whenSafe } from './shared/updates';
// #ifdef H5
import { checkUpdates, refreshPage } from './shared/pwa';
// #endif
// #ifdef MP-WEIXIN
import { onPageNotFound } from '@dcloudio/uni-app';
onPageNotFound(({ path }) => {
  if (path !== 'pages/index/index') returnHome();
});
// #endif

let lastCheck = Date.now();
let timer: ReturnType<typeof setInterval> | undefined;
function check() {
  lastCheck = Date.now();
  // #ifdef H5
  void checkUpdates();
  // #endif
  // #ifdef MP-WEIXIN
  void checkCatalogUpdate();
  // #endif
}
onShow(() => {
  setUpdateVisible(true);
  if (Date.now() - lastCheck >= 5 * 60_000) check();
  timer ??= setInterval(check, 15 * 60_000);
});
onHide(() => {
  setUpdateVisible(false);
  clearInterval(timer);
  timer = undefined;
});
onLaunch(() => {
  startCatalogSession(activate => {
    // #ifdef H5
    refreshPage();
    // #endif
    // #ifdef MP-WEIXIN
    whenSafe(() => {
      activate();
      uni.reLaunch({ url: '/pages/index/index' }).catch(() => uni.showToast({ title: '请重新打开小程序', icon: 'none' }));
    });
    // #endif
  }, returnHome);
  // #ifdef H5
  window.addEventListener("online", check);
  // #endif
  // #ifdef MP-WEIXIN
  uni.onNetworkStatusChange(({ isConnected }) => { if (isConnected) check(); });
  const manager = uni.getUpdateManager?.();
  manager?.onUpdateReady(() => whenSafe(() => manager.applyUpdate(), 2));
  // #endif
  // #ifndef H5
  trackCatalogs();
  // Expose only bounded, local diagnostics for the WeChat developer console.
  const app = getApp<{ globalData?: Record<string, unknown> }>();
  if (app) (app.globalData ??= {}).wikiPerformance = performanceSnapshot;
  // #endif
  reloadJournal();
  loadTheme();
  // #ifdef H5
  // UniApp 在挂载和异步加载套组时会写入导航栏短标题。仅在当前静态页面恢复完整标题。
  const title = document.querySelector('title');
  const seoTitle = document.querySelector<HTMLMetaElement>('meta[property="og:title"]')?.content;
  // 离线访问其他路由时，Service Worker 会复用首页外壳，此时保留 UniApp 的页面标题。
  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  const pathname = canonical && new URL(canonical.href).pathname;
  if (title && seoTitle && pathname === location.pathname) {
    const restoreTitle = () => {
      if (location.pathname === pathname && document.title !== seoTitle) document.title = seoTitle;
    };
    restoreTitle();
    new MutationObserver(restoreTitle).observe(title, { childList: true, characterData: true, subtree: true });
  }
  // 路由模块失效时直接回首页。普通接口和图片错误由对应组件处理。
  getApp<{ $router?: { onError(handler: () => void): void } }>()?.$router?.onError(returnHome);
  window.addEventListener("storage", reloadJournal);
  window.addEventListener("pageshow", reloadJournal);
  // #endif
});
</script>

<style>
/* #ifndef H5 */
@import "./styles/design.css";
@import "./styles/weixin-controls.css";
@import "./styles/photos.css";
/* #endif */
@import "./styles/home.css";
@import "./styles/journal.css";
@import "./styles/people.css";
@import "./styles/catalog.css";
@import "./styles/guides.css";
@import "./styles/market.css";

/* #ifdef H5 */
html[data-theme="night"] { color-scheme: dark; }
/* #endif */

.wiki-shell {
  --paper: var(--paper-card);
  --muted: var(--ink-muted);
  --line: var(--line-soft);
  --tint: var(--paper-soft);
  --tint-strong: var(--yellow-soft);
  --accent: var(--blue-ink);
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  color: var(--ink);
}
.wiki-shell .page-main { width: 100%; flex: 1; }
.wiki-panel { border: 1px solid var(--line-soft); border-radius: var(--radius-md); background: var(--paper-card); padding: 16px; box-shadow: var(--shadow-card); }
.wiki-stack { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.wiki-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(235px, 100%), 1fr)); gap: 10px; }
.wiki-row { display: flex; gap: 7px; flex-wrap: wrap; align-items: center; }
.wiki-grow { flex: 1; min-width: 0; }
.wiki-title, .creature-title { display: block; font-size: 25px; line-height: 1.25; font-weight: 900; }
.wiki-heading, .creature-section-title { display: block; font-size: 17px; font-weight: 900; }
.wiki-bold { font-weight: 800; }
.wiki-muted, .creature-muted { color: var(--ink-muted); font-size: 13px; }
.wiki-link, .creature-link { color: var(--blue-ink); }
.wiki-shell .wiki-button {
  display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; margin: 0;
  padding: 5px 12px; border: 1px solid var(--line-soft); border-radius: 999px;
  background: var(--paper-soft); color: var(--ink); font-size: 13px; font-weight: 700; line-height: 1.5;
}
.wiki-shell .wiki-button:hover, .wiki-shell .wiki-button-active { background: var(--yellow-soft); border-color: var(--gold); }
.wiki-shell .wiki-input {
  display: block; box-sizing: border-box; min-width: 0; height: auto; min-height: 38px; padding: 7px 12px;
  border: 1px solid var(--line-soft); border-radius: 12px; background: var(--paper-card); color: var(--ink);
}
.wiki-input:focus-within { outline: 2px solid var(--yellow); outline-offset: 1px; }
.wiki-thumb { width: 52px; height: 52px; flex: none; }
.wiki-hero-image { width: 100%; height: 100%; flex: none; }
.wiki-tags, .creature-tags { display: flex; flex-wrap: wrap; gap: 5px; }
.wiki-tag, .creature-tag { padding: 2px 8px; border-radius: 999px; color: var(--blue-ink); background: var(--blue-soft); font-size: 12px; }
.wiki-empty { padding: 30px 15px; text-align: center; }
.wiki-empty .wiki-button { margin-top: 12px; }
.wiki-copy, .creature-copy { white-space: pre-line; }
.wiki-list-row { display: flex; align-items: center; gap: 8px; padding: 7px 0; border-bottom: 1px dashed var(--line-soft); }
.wiki-specs { display: grid; grid-template-columns: repeat(auto-fit, minmax(125px, 1fr)); gap: 7px; }
.wiki-spec { padding: 7px 9px; background: var(--paper-soft); border-radius: var(--radius-sm); }
.wiki-shell .journal-panel-title-row .wiki-heading { font-size: 19px; }
.wiki-shell .control-icon { flex: none; display: inline-block; font-size: 18px; line-height: 1; }
.wiki-shell .section-title-group { min-width: 0; }
.wiki-shell .section-title { margin: 0; }
.wiki-shell .filter-bar { background: var(--paper-card); border: 1px solid var(--line-soft); border-radius: var(--radius-md); padding: 11px 14px; }
.wiki-shell .filter-bar .wiki-input { background: var(--paper-soft); border-radius: 999px; }
.wiki-shell .filter-bar .wiki-input:focus-within { background: var(--paper-card); }
.wiki-shell .filter-bar .page-title { margin: 0; }
/* uni-button 默认的左右自动外边距会把每行剩余宽度分到按钮两侧。 */
.filter-group-pills { justify-content: flex-start; }
.filter-group-pills .filter-pill { margin: 0; flex: none; }
.filter-quick-link.guide-quick-link {
  display: inline-flex;
  align-items: center;
  border: 1px solid #5933a1;
  background: #6f42bb;
  color: #fff;
  box-shadow: 0 2px 6px rgb(76 38 143 / 25%);
  text-decoration: none;
  white-space: nowrap;
}
.filter-quick-link.guide-quick-link:hover,
.filter-quick-link.guide-quick-link:focus-visible {
  border-color: #48227e;
  background: #573096;
}
.guide-quick-link:focus-visible { outline: 2px solid var(--purple-ink); outline-offset: 2px; }
.wiki-shell .bottom-brand-sub { font-size: .72rem; opacity: .75; font-weight: 400; }
</style>
