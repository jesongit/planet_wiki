// VERSION and CONFIG are generated from the finished H5 output by build-pwa.mjs.
const prefix = 'starnote-';
const current = prefix + VERSION;
const historyCache = prefix + 'history';
async function history() {
  const response = await caches.match('/sw.js', { cacheName: historyCache });
  return response ? response.json() : {};
}
const images = `${current}-images`;
const data = new Set(CONFIG.data);
const imageLimit = 160;
const marker = `<meta name="wiki-release" content="${CONFIG.release}">`;
const publicResponse = response => response.status === 200 && !response.redirected &&
  !/no-store|private/i.test(response.headers.get('cache-control') || '') &&
  !/cookie|authorization|\*/i.test(response.headers.get('vary') || '');

// Stop at the release tag even if the server is still streaming the body.
async function releaseTag(response) {
  if (!response.body) return;
  const reader = response.clone().body.getReader();
  const decoder = new TextDecoder();
  let remaining = 8192, head = '';
  try {
    while (remaining > 0) {
      const { done, value } = await reader.read();
      if (done) break;
      head += decoder.decode(value.subarray(0, remaining), { stream: true });
      remaining -= value.byteLength;
      const tag = head.match(/<meta name="wiki-release" content="[^"]*">/);
      if (tag || head.includes('</head>')) return tag?.[0];
    }
  } finally {
    // Waiting for the cloned branch to cancel would also wait for the original.
    void reader.cancel().catch(() => {});
  }
}

async function matchesHash(response, expected) {
  const hash = await crypto.subtle.digest('SHA-256', await response.arrayBuffer());
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('') === expected;
}

async function install() {
  const cache = await caches.open(current);
  const paths = Object.keys(CONFIG.hashes);
  async function download() {
    while (paths.length) {
      const path = paths.pop();
      const response = await fetch(path, { cache: 'reload', credentials: 'omit' });
      if (!publicResponse(response)) throw Error(`Unavailable core asset ${path}`);
      // Pages may inject analytics into HTML. Check its release marker instead.
      if (path === '/') {
        if (await releaseTag(response) !== marker) throw Error('Inconsistent shell');
      } else if (!await matchesHash(response.clone(), CONFIG.hashes[path])) {
        throw Error(`Inconsistent core asset ${path}`);
      }
      await cache.put(path, response);
    }
  }
  const results = await Promise.allSettled(Array.from({ length: 6 }, download));
  const failure = results.find(result => result.status === 'rejected');
  if (failure) {
    await caches.delete(current);
    throw failure.reason;
  }
}
self.addEventListener('install', event => event.waitUntil(install()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  // One prior set of code/data can still be required by tabs editing a journal.
  const keys = (await caches.keys()).filter(key => key.startsWith(prefix));
  // A failed or superseded installation must never become the previous release.
  const previous = (await history()).active;
  const state = await caches.open(historyCache);
  await state.put('/sw.js', Response.json({ active: current, previous }));
  await Promise.all(keys.filter(key => ![historyCache, current, images, previous].includes(key)).map(key => caches.delete(key)));
  await self.clients.claim();
})()));

function kind(url) {
  const { origin, pathname, search } = new URL(url);
  if (origin !== self.location.origin || search) return;
  if (Object.hasOwn(CONFIG.hashes, pathname)) return 'core';
  if (Object.hasOwn(CONFIG.lazy, pathname)) return 'code';
  if (data.has(pathname)) return 'data';
  if (/^\/(assets|first-icons|thumbnails)\/[\w%./-]+\.(png|jpe?g|webp|gif|svg|avif)$/i.test(pathname)) return 'image';
}

let writes = Promise.resolve();
function saveImage(cache, url, response) {
  // Serialize mutations so simultaneous gallery requests cannot exceed the limit.
  writes = writes.then(async () => {
    const blob = await response.blob();
    if (blob.size > 512 * 1024) return;
    const keys = await cache.keys();
    for (const key of keys.slice(0, Math.max(0, keys.length - imageLimit + 1))) await cache.delete(key);
    await cache.put(url, new Response(blob, { headers: { 'Content-Type': blob.type } }));
  }).catch(() => {});
  return writes;
}

async function asset(url, type, extend) {
  const cache = await caches.open(type === 'image' ? images : current);
  const hit = await cache.match(url);
  if (hit) return hit;
  const response = await fetch(url, { credentials: 'omit' });
  const mime = response.headers.get('content-type') || '';
  if (publicResponse(response)) {
    if (type === 'code') {
      extend((async () => {
        const copy = response.clone();
        if (await matchesHash(copy.clone(), CONFIG.lazy[new URL(url).pathname])) await cache.put(url, copy);
      })().catch(() => {}));
    }
    if (type === 'image' && mime.startsWith('image/')) extend(saveImage(cache, url, response.clone()));
    if (type === 'data' && mime.includes('application/json')) extend(cache.put(url, response.clone()).catch(() => {}));
  }
  return response;
}

self.addEventListener('message', event => {
  if (event.data === 'apply-update') event.waitUntil(self.skipWaiting());
  // On first install the initial requests predate clients.claim(). Re-fetch only
  // public, already requested files, never copying request credentials or headers.
  if (Array.isArray(event.data?.warm)) event.waitUntil((async () => {
    const queue = event.data.warm.filter(url => ['image', 'data', 'code'].includes(kind(url)))
      .slice(0, imageLimit + data.size + Object.keys(CONFIG.lazy).length);
    async function warm() {
      while (queue.length) {
        const url = queue.shift();
        let saved;
        await asset(url, kind(url), pending => { saved = pending; }).catch(() => {});
        await saved;
      }
    }
    await Promise.all(Array.from({ length: 4 }, warm));
  })());
});

function offline() {
  return new Response('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>暂时离线 · 星布谷星笺</title><main style="max-width:30em;margin:15vh auto;padding:2em;color:#126365"><h1>暂时离线</h1><p>此页需要联网或尚未缓存。请联网后重试。</p><a href="/">返回星笺首页</a></main></html>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

async function navigate(request, path) {
  const required = CONFIG.dependencies[CONFIG.routes[path]];
  try {
    const response = await fetch(request);
    if (!publicResponse(response) || !response.headers.get('content-type')?.includes('text/html')) return response;
    // Check every H5 document, including the online-only market and query links.
    // Keep the browser's original location but never store navigation responses.
    const tag = await releaseTag(response);
    if (!tag || tag === marker) return response;
    return await caches.match('/', { cacheName: current }) || response;
  } catch {
    if (!required) return offline();
    const cache = await caches.open(current);
    if (!(await Promise.all(required.map(file => cache.match(file)))).every(Boolean)) return offline();
    // uni-app resolves the canonical route from location, including SPA visits.
    return await cache.match('/') || offline();
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin ||
      request.headers.has('authorization') || request.headers.has('range') || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(navigate(request, url.pathname));
    return;
  }
  if (url.search) return;
  const type = kind(request.url);
  if (type) event.respondWith(asset(request.url, type, pending => event.waitUntil(pending)));
  else if (/^\/(assets\/[^/]+\.(js|css)|data\/v\/[a-f0-9]{10}\/[\w/-]+\.json)$/.test(url.pathname)) {
    event.respondWith((async () => {
      const { previous } = await history();
      if (previous) {
        const hit = await caches.match(request, { cacheName: previous });
        if (hit) return hit;
      }
      return fetch(request);
    })());
  }
});
