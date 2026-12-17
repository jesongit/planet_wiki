// VERSION and CONFIG are generated from the finished H5 output by build-pwa.mjs.
const prefix = 'starnote-';
const current = prefix + VERSION;
const historyCache = prefix + 'history';
async function history() {
  const response = await caches.match('/sw.js', { cacheName: historyCache });
  return response ? response.json() : {};
}
const images = `${current}-images`;
const manifestPath = '/data/manifest.json';
const previousPath = '/data/manifest.json?previous';
const versioned = /^\/data\/v\/[a-f0-9]{10}\/((?:[\w-]+\/)*[\w-]+\.json)$/;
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

// Only the public, immutable files named by a validated manifest are eligible.
function filesOf(m) {
  if (!m) return [];
  return Object.entries(m.files).flatMap(([key, value]) => [value].flat().map((name, index) => ({
    key, index, path: `${m.basePath}/${name}`, hash: m.fileHashes[name],
  }))).filter(file => file.path !== `${m.basePath}/${m.files.consignmentCatalog}`);
}

async function parseManifest(response) {
  if (!response || !publicResponse(response) || !response.headers.get('content-type')?.includes('application/json')) return;
  const m = await response.json().catch(() => null);
  if (m?.schemaVersion !== 1 || typeof m.dataVersion !== 'string' || typeof m.hash !== 'string' ||
      !/^[a-f0-9]{10}$/.test(m.hash) || m.basePath !== `/data/v/${m.hash}` ||
      typeof m.files?.home !== 'string' || !Array.isArray(m.files.furnitureChunks) || !Array.isArray(m.files.appearanceChunks) ||
      !m.fileHashes || !Object.entries(m.files).every(([key, value]) => key.endsWith('Chunks') ? Array.isArray(value) : typeof value === 'string') ||
      !Object.values(m.files).flat().every(name => typeof name === 'string' && /^(?:[\w-]+\/)*[\w-]+\.json$/.test(name) &&
        typeof m.fileHashes[name] === 'string' && /^[a-f0-9]{64}$/.test(m.fileHashes[name]))) return;
  if (m.planetSchema !== undefined && (m.planetSchema !== '1.2.0' || !m.releaseSequence)) return;
  if (m.releaseSequence !== undefined || m.releaseBase !== undefined) {
    if (!Number.isSafeInteger(m.releaseSequence) || m.releaseSequence < 1 || m.releaseBase !== `/data/releases/${m.releaseSequence}`) return;
  }
  return m;
}

async function chunk(cache, file) {
  const hit = await cache.match(file.path);
  if (hit) return hit;
  const response = await fetch(file.path, { credentials: 'omit', cache: 'no-cache', signal: AbortSignal.timeout(15000) });
  if (!publicResponse(response) || !response.headers.get('content-type')?.includes('application/json') ||
      !await matchesHash(response.clone(), file.hash)) throw Error(`Invalid data ${file.path}`);
  const value = await response.clone().json();
  if (!value || typeof value !== 'object') throw Error(`Invalid JSON ${file.path}`);
  await cache.put(file.path, response.clone());
  return response;
}

// Stage the home page and the user's existing offline coverage under immutable
// URLs. Publishing the manifest last keeps interrupted updates recoverable.
async function refreshManifest(url) {
  const cache = await caches.open(current);
  const saved = await cache.match(manifestPath);
  const old = await parseManifest(saved?.clone());
  try {
    const response = await fetch(url, { cache: 'no-cache', credentials: 'omit', signal: AbortSignal.timeout(10000) });
    const next = await parseManifest(response.clone());
    if (!next || (old?.releaseSequence && (!(next.releaseSequence >= old.releaseSequence) ||
        (next.releaseSequence === old.releaseSequence && next.hash !== old.hash)))) throw Error('Invalid data manifest');
    const files = filesOf(next);
    const home = files.find(file => file.key === 'home');
    if (!home) throw Error('Missing home');
    await chunk(cache, home);
    if (old && next.hash !== old.hash) {
      const cached = new Set((await cache.keys()).map(request => new URL(request.url).pathname));
      const queue = [];
      for (const file of filesOf(old)) {
        if (file.key === 'home' || !cached.has(file.path)) continue;
        const replacement = files.find(other => other.key === file.key && other.index === file.index);
        if (replacement) queue.push(replacement);
        else if (!Array.isArray(next.files[file.key])) throw Error(`Missing data ${file.key}`);
      }
      async function stage() {
        while (queue.length) await chunk(cache, queue.pop());
      }
      await Promise.all(Array.from({ length: 4 }, stage));
      await cache.put(previousPath, saved.clone());
      await cache.put(manifestPath, response.clone());
      for (const path of cached) {
        if (versioned.test(path) && !path.startsWith(old.basePath + '/') && !path.startsWith(next.basePath + '/')) {
          await cache.delete(path).catch(() => {});
        }
      }
    } else {
      await cache.put(manifestPath, response.clone());
    }
    return response;
  } catch (error) {
    if (old) return saved;
    throw error;
  }
}

let updating;
function manifest(url = manifestPath) {
  updating ??= refreshManifest(url).finally(() => { updating = undefined; });
  return updating.then(response => response.clone());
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
  const results = await Promise.allSettled([...Array.from({ length: 6 }, download), manifest()]);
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
  if (/^\/data\/images\/(?:standard|thumb|hd)\/[a-f0-9]\/[a-f0-9]{64}\.webp$/.test(pathname)) return 'image';
  if (versioned.test(pathname) && !pathname.endsWith('/consignment-catalog.json')) return 'data';
  if (/^\/(?:data\/releases\/[1-9]\d*\/)?(assets|first-icons|thumbnails)\/[\w%./-]+\.(png|jpe?g|webp|gif|svg|avif)$/i.test(pathname)) return 'image';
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
  if (type === 'data') {
    const { pathname } = new URL(url);
    for (const key of [manifestPath, previousPath]) {
      const m = await parseManifest(await cache.match(key));
      const file = filesOf(m).find(entry => entry.path === pathname);
      if (file) return chunk(cache, file);
    }
    // Another tab may still be using the preceding worker's data.
    const { previous } = await history();
    if (previous) {
      const hit = await caches.match(url, { cacheName: previous });
      if (hit) return hit;
    }
    return fetch(url, { credentials: 'omit' });
  }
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
  }
  return response;
}

self.addEventListener('message', event => {
  if (event.data === 'apply-update') event.waitUntil(self.skipWaiting());
  // On first install the initial requests predate clients.claim(). Re-fetch only
  // public, already requested files, never copying request credentials or headers.
  if (Array.isArray(event.data?.warm)) event.waitUntil((async () => {
    const cache = await caches.open(current);
    const data = new Set(filesOf(await parseManifest(await cache.match(manifestPath))).map(file => file.path));
    const queue = event.data.warm.filter(url => ['image', 'code'].includes(kind(url)) ||
      (kind(url) === 'data' && data.has(new URL(url).pathname)))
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
  try {
    const response = await fetch(request);
    if (!publicResponse(response) || !response.headers.get('content-type')?.includes('text/html')) return response;
    // Check every H5 document, including the online-only market and query links.
    // Keep the browser's original location but never store navigation responses.
    const tag = await releaseTag(response);
    if (!tag || tag === marker) return response;
    return await caches.match('/', { cacheName: current }) || response;
  } catch {
    const pattern = path.replace(/\/?$/, '/').replace(/\/page\/(?:\d+|all)\/$/, '/page/:page/').replace(/\/\d+\/$/, '/:id/');
    const required = !path.includes(':') && CONFIG.dependencies[CONFIG.routes[pattern]];
    if (!required) return offline();
    const cache = await caches.open(current);
    const m = await parseManifest(await cache.match(manifestPath));
    if (!m) return offline();
    const paths = required.map(key => key.startsWith('/') ? key : `${m.basePath}/${m.files[key]}`);
    if (!(await Promise.all(paths.map(file => cache.match(file)))).every(Boolean)) return offline();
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
  if (url.pathname === manifestPath && (!url.search || /^\?foreground=\d+$/.test(url.search))) {
    event.respondWith(manifest(url.pathname + url.search));
    return;
  }
  if (url.search) return;
  const type = kind(request.url);
  if (type) event.respondWith(asset(request.url, type, pending => event.waitUntil(pending)));
  else if (/^\/assets\/[^/]+\.(js|css)$/.test(url.pathname)) {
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
