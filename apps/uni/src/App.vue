<script setup lang="ts">
import { onLaunch } from "@dcloudio/uni-app";
import { reloadJournal } from "./shared/journal";
import { loadTheme } from "./shared/theme";

onLaunch(() => {
  reloadJournal();
  loadTheme();
  // #ifdef H5
  window.addEventListener("storage", reloadJournal);
  window.addEventListener("pageshow", reloadJournal);
  // #endif
});
</script>

<style>
/* #ifndef H5 */
@import "./styles/mini.css";
/* #endif */

/* #ifdef H5 */
uni-page-body { min-height: 100vh; }
uni-button { margin: 0; font-family: inherit; color: inherit; }
uni-button::after { border: 0; }
.wiki-shell .official-brand-logo { width: auto; }
.wiki-shell .scrapbook-photo-frame > img { width: 100%; }
.wiki-shell .home-catch-pill { justify-content: center; }
.wiki-shell .nav-drop-wrap.is-open .nav-drop-menu { opacity: 1; visibility: visible; transform: translateX(-50%); }
.wiki-shell .nav-drop-wrap.is-open .nav-caret { transform: rotate(180deg); }
.wiki-shell .mobile-journal.is-open .mobile-drawer-backdrop { opacity: 1; pointer-events: auto; }
.wiki-shell .mobile-journal.is-open .mobile-drawer-panel { transform: translateX(0); visibility: visible; }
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
.wiki-modal-backdrop {
  position: fixed; inset: 0; z-index: 150; display: grid; place-items: center; padding: 12px;
  background: rgba(34, 28, 22, 0.46); backdrop-filter: blur(4px);
}
.wiki-shell .wiki-modal {
  width: 100%; max-height: 86vh; overflow: auto; overscroll-behavior: contain;
  border-radius: 26px; background: var(--paper-card); box-shadow: var(--shadow-lg);
}
.wiki-shell .journal-panel-title-row .wiki-heading { font-size: 19px; }
.wiki-shell .control-icon { flex: none; display: inline-block; font-size: 18px; line-height: 1; }
.wiki-shell .section-head { gap: 8px; }
.wiki-shell .section-title-group { min-width: 0; }
.wiki-shell .section-title { margin: 0; }
.wiki-shell .filter-bar { background: var(--paper-card); border: 1px solid var(--line-soft); border-radius: var(--radius-md); padding: 11px 14px; }
.wiki-shell .filter-bar .wiki-input { background: var(--paper-soft); border-radius: 999px; }
.wiki-shell .filter-bar .wiki-input:focus-within { background: var(--paper-card); }
.wiki-shell .filter-bar .page-title { margin: 0; }
.wiki-shell .bottom-brand-sub { font-size: .72rem; opacity: .75; font-weight: 400; }
.wiki-shell .footer-links { display: flex; flex-wrap: wrap; gap: 7px 14px; }
.wiki-shell .footer-links a, .wiki-shell .footer-links view { color: inherit; }
</style>
