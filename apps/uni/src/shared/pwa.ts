import { ref, shallowRef } from 'vue';

import { whenSafe } from './updates';
import { checkCatalogUpdate } from './data';

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
const display = matchMedia('(display-mode: standalone)');
export const showInstall = ref(!!document.querySelector('link[rel="manifest"]') && !display.matches &&
  !(navigator as Navigator & { standalone?: boolean }).standalone);
export const promptEvent = shallowRef<InstallEvent>();
export const canCheck = !!document.querySelector('link[rel="manifest"]');
let registration: ServiceWorkerRegistration | undefined;
let checking: Promise<string> | undefined;
let refreshing = false;

export function refreshPage() {
  whenSafe(() => {
    if (refreshing) return;
    // 节点切换期间即使先后拿到不同版本，也不连续刷新。
    try {
      const key = 'starnote-last-refresh';
      if (Date.now() - Number(sessionStorage.getItem(key)) < 15000) return;
      sessionStorage.setItem(key, String(Date.now()));
    } catch { /* 禁用存储时仍可切版。 */ }
    refreshing = true;
    location.reload();
  });
}

export async function checkUpdates(manual = false) {
  const title = await (checking ??= Promise.all([
    registration?.update().then(() => true, () => false) ?? Promise.resolve(!('serviceWorker' in navigator)),
    checkCatalogUpdate(),
  ]).then(([ok, data]) => {
    if (!ok || data === undefined || !navigator.onLine) return '暂时无法确认更新';
    return data || registration?.installing || registration?.waiting ? '正在更新' : '已是最新版本';
  }).finally(() => { checking = undefined; }));
  if (manual && !refreshing) uni.showToast({ title, icon: 'none' });
}

export async function install() {
  const prompt = promptEvent.value;
  if (!prompt) return;
  promptEvent.value = undefined;
  await prompt.prompt();
  if ((await prompt.userChoice).outcome === 'accepted') showInstall.value = false;
}

async function register() {
  const workers = navigator.serviceWorker;
  const firstVisit = !workers.controller;
  let controlled = !firstVisit;
  workers.addEventListener('controllerchange', () => {
    if (!workers.controller) return;
    if (controlled) refreshPage();
    controlled = true;
  });
  registration = await workers.register('/sw.js', { updateViaCache: 'none' });
  if (!firstVisit) return;
  const ready = await workers.ready;
  // An initial deep link may finish loading before the worker can intercept it.
  const warm = (entries: PerformanceEntry[]) => {
    const urls = entries.map(entry => entry.name).filter(name => {
      const url = new URL(name);
      return url.origin === location.origin && !url.search && /^\/(assets|first-icons|thumbnails|data\/v|data\/releases\/[1-9]\d*\/assets)\//.test(url.pathname);
    });
    if (urls.length) ready.active?.postMessage({ warm: [...new Set(urls)] });
  };
  warm(performance.getEntriesByType('resource'));
  if (document.readyState !== 'complete') window.addEventListener('load', () => warm(performance.getEntriesByType('resource')), { once: true });
}

if (canCheck) {
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    promptEvent.value = event as InstallEvent;
  });
  window.addEventListener('appinstalled', () => { showInstall.value = false; });
  display.addEventListener('change', () => { if (display.matches) showInstall.value = false; });
  if ('serviceWorker' in navigator) void register().catch(error => console.warn('离线功能暂不可用', error));
}
