import { ASSET_BASE } from '../config/env.ts';
import { recordPerf } from './performance.ts';

declare const wx: typeof uni & { env: { USER_DATA_PATH: string } };
const LIMIT = 30 * 1024 * 1024;
const orderStorage = 'wiki-images-order-v1';
const FILE = /^(?:r2-[a-f0-9]{64}\.webp|(?:img|thumb)-[a-f0-9]{24}\.webp|[a-f0-9]{10}-\d{1,10}(?:_-?\d{1,20}_[a-f0-9]{16})?\.png)$/;
let version = '';
// filename() only admits ASSET_BASE. Keep this decision in memory for that origin only.
let assetDomainDenied = false;

function isDomainDenial(error: unknown) {
  const message = String((error as { errMsg?: string } | null)?.errMsg ?? (error instanceof Error ? error.message : error));
  return /\b(?:url|domain) (?:is )?not in (?:the )?(?:downloadFile )?domain list\b|\bdomain (?:is )?not allowed\b|不在(?:以下)?\s*(?:downloadFile\s*)?合法域名列表/i.test(message);
}

export function setImageVersion(hash: string) {
  version = /^[a-f0-9]{10}$/.test(hash) ? hash : '';
}

// Only public content hashes or known icon formats tied to a validated manifest.
function filename(url: string) {
  if (!ASSET_BASE.startsWith('https://') || !url.startsWith(ASSET_BASE + '/')) return;
  const path = url.slice(ASSET_BASE.length);
  const image = /^\/data\/images\/(?:standard|thumb|hd)\/[a-f0-9]\/([a-f0-9]{64})\.webp$/.exec(path);
  if (image) return 'r2-' + image[1] + '.webp';
  const match = /^\/(assets\/wiki\/optimized|thumbnails)\/([a-f0-9]{24})\.webp$/.exec(path);
  if (match) return `${match[1] === 'thumbnails' ? 'thumb' : 'img'}-${match[2]}.webp`;
  if (!version) return;
  const icon = /^\/assets\/standalone\/(\d{1,10}\.png)$/.exec(path)
    ?? /^\/assets\/wiki\/client\/png\/(\d{1,10}_-?\d{1,20}_[a-f0-9]{16}\.png)$/.exec(path);
  if (icon) return `${version}-${icon[1]}`;
}

function openCache() {
  if (typeof wx === 'undefined' || !wx.env?.USER_DATA_PATH || !wx.downloadFile || !wx.getFileSystemManager) return;
  const fs = wx.getFileSystemManager();
  const dir = `${wx.env.USER_DATA_PATH}/wiki-images-v1`;
  if (!fs?.stat || !fs.copyFileSync || !fs.statSync || !fs.unlinkSync) return;
  try { fs.accessSync(dir); } catch { fs.mkdirSync(dir, true); }
  // Reconcile on disk once, including writes completed just before a process exit.
  const sizes = new Map<string, number>();
  let bytes = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function touch(name: string, size: number) {
    sizes.delete(name);
    sizes.set(name, size);
    if (!timer) timer = setTimeout(() => {
      timer = undefined;
      try { wx.setStorageSync(orderStorage, [...sizes.keys()]); } catch { /* optional recency hint */ }
    }, 1000);
  }
  function remove(name: string) {
    if (!sizes.has(name)) return;
    fs.unlinkSync(`${dir}/${name}`);
    bytes -= sizes.get(name)!;
    sizes.delete(name);
  }
  function trim(incoming: number) {
    for (const name of sizes.keys()) {
      if (bytes + incoming <= LIMIT) break;
      remove(name);
      recordPerf('image.evict');
    }
  }
  const ready = new Promise<void>((resolve, reject) => fs.stat({
    path: dir, recursive: true, fail: reject,
    success({ stats }) {
      try {
        if (!Array.isArray(stats)) throw new Error('Missing directory stats');
        for (const entry of stats) {
          const name = entry.path.replace(dir + '/', '').replace(/^\//, '');
          if (!FILE.test(name) || !entry.stats.isFile()) continue;
          sizes.set(name, entry.stats.size);
          bytes += entry.stats.size;
        }
        let order: unknown;
        try { order = wx.getStorageSync(orderStorage); } catch { /* use filesystem order */ }
        if (Array.isArray(order)) for (const key of order) {
          if (!sizes.has(key)) continue;
          const size = sizes.get(key)!;
          sizes.delete(key);
          sizes.set(key, size);
        }
        trim(0);
        resolve();
      } catch (error) { reject(error); }
    },
  }));
  async function load(job: Job) {
    await ready;
    const { url, name } = job;
    // The component may have left the viewport while the directory was being scanned.
    if (!job.listeners.size || filename(url) !== name) return url;
    if (assetDomainDenied) return '';
    const path = `${dir}/${name}`;
    const cached = sizes.get(name);
    if (cached) {
      touch(name, cached);
      recordPerf('image.hit', { bytes: cached });
      return path;
    }
    const start = Date.now();
    const temp = await new Promise<string>((resolve, reject) => wx.downloadFile({
      url: name.endsWith('.png') ? `${url}?v=${name.slice(0, 10)}` : url,
      timeout: 12000, fail: reject,
      success(res) {
        if (res.statusCode === 200 && res.tempFilePath) resolve(res.tempFilePath);
        else reject(new Error('Image unavailable'));
      },
    })).catch(error => {
      if (isDomainDenial(error)) assetDomainDenied = true;
      throw error;
    });
    if (assetDomainDenied) return '';
    const stat = fs.statSync(temp);
    if (Array.isArray(stat) || !stat.size || stat.size > LIMIT) throw new Error('Invalid image size');
    recordPerf('image.download', { bytes: stat.size, ms: Date.now() - start });
    // Keep eviction and insertion together so concurrent downloads share the same budget.
    trim(stat.size);
    fs.copyFileSync(temp, path);
    bytes += stat.size;
    touch(name, stat.size);
    return path;
  }
  return { load, remove };
}

let cache: ReturnType<typeof openCache>;
export function invalidateImage(localPath: string) {
  const name = localPath.slice(localPath.lastIndexOf('/') + 1);
  if (FILE.test(name)) try { cache?.remove(name); } catch { /* original URL still works */ }
}

type Listener = (src: string) => void;
type Job = { name: string; url: string; started: boolean; listeners: Map<Listener, number> };
const jobs = new Map<string, Job>();
let running = 0;
let warming = false;

function drain() {
  while (running < 4) {
    let next: Job | undefined;
    let priority = -1;
    for (const job of jobs.values()) {
      if (job.started) continue;
      const rank = Math.max(0, ...job.listeners.values());
      if (rank === 0 && warming) continue;
      if (rank > priority) { next = job; priority = rank; }
      if (rank === 3) break;
    }
    if (!next) return;
    void run(next, priority === 0);
  }
}

async function run(job: Job, background: boolean) {
  running++;
  if (background) warming = true;
  job.started = true;
  let src = job.url;
  try {
    cache ??= openCache();
    if (cache) src = await cache.load(job);
  } catch {
    src = '';
    recordPerf('image.fallback');
  } finally {
    running--;
    if (background) warming = false;
    jobs.delete(job.name);
    Promise.resolve().then(drain);
  }
  for (const listener of job.listeners.keys()) listener(src);
}

function enqueue(url: string, listener: Listener, priority: number) {
  const name = filename(url);
  if (!name || typeof wx === 'undefined' || !wx.getFileSystemManager || !wx.downloadFile) {
    listener(url);
    return () => {};
  }
  if (assetDomainDenied) {
    listener(''); // requestImage supplies the original image even for a thumbnail request.
    return () => {};
  }
  let job = jobs.get(name);
  if (!job) {
    job = { name, url, started: false, listeners: new Map() };
    jobs.set(name, job);
  } else recordPerf('image.dedupe');
  job.listeners.set(listener, priority);
  Promise.resolve().then(drain);
  return () => {
    if (!job.listeners.delete(listener)) return;
    if (!job.started && !job.listeners.size) {
      jobs.delete(name);
      recordPerf('image.cancel');
    }
  };
}

export function requestImage(url: string, listener: Listener, priority: 'high' | 'low' | 'auto' = 'auto', fallback = url) {
  return enqueue(url, src => listener(src || fallback), priority === 'high' ? 3 : priority === 'low' ? 1 : 2);
}

export function prefetchImages(urls: string[]): () => void {
  const tasks = [...new Set(urls)].map(url => enqueue(url, () => {}, 0));
  return () => tasks.forEach(cancel => cancel());
}
