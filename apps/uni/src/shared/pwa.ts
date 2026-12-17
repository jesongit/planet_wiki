import { ref, shallowRef } from 'vue';

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
const display = matchMedia('(display-mode: standalone)');
export const showInstall = ref(!!document.querySelector('link[rel="manifest"]') && !display.matches &&
  !(navigator as Navigator & { standalone?: boolean }).standalone);
export const promptEvent = shallowRef<InstallEvent>();
export const updateReady = ref(false);
export const postponed = ref(false);
let waiting: ServiceWorker | null = null;
let applying = false;

export async function install() {
  const prompt = promptEvent.value;
  if (!prompt) return;
  promptEvent.value = undefined;
  await prompt.prompt();
  if ((await prompt.userChoice).outcome === 'accepted') showInstall.value = false;
}

export function applyUpdate() {
  if (!waiting || waiting.state === 'activated') return location.reload();
  applying = true;
  waiting.postMessage('apply-update');
}

async function register() {
  const workers = navigator.serviceWorker;
  const firstVisit = !workers.controller;
  workers.addEventListener('controllerchange', () => {
    if (applying) location.reload();
    else if (waiting) waiting = null; // Another tab upgraded. Keep this editor open.
  });
  const registration = await workers.register('/sw.js', { updateViaCache: 'none' });
  function check() {
    if (registration.waiting && workers.controller) {
      waiting = registration.waiting;
      updateReady.value = true;
      postponed.value = false;
    }
  }
  function watchInstall() {
    registration.installing?.addEventListener('statechange', check);
  }
  registration.addEventListener('updatefound', watchInstall);
  watchInstall();
  check();
  window.addEventListener('online', () => registration.update().catch(() => {}));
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

if (document.querySelector('link[rel="manifest"]')) {
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    promptEvent.value = event as InstallEvent;
  });
  window.addEventListener('appinstalled', () => { showInstall.value = false; });
  display.addEventListener('change', () => { if (display.matches) showInstall.value = false; });
  if ('serviceWorker' in navigator) void register().catch(error => console.warn('离线功能暂不可用', error));
}
