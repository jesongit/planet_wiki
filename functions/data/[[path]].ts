import type { KVNamespace } from '@cloudflare/workers-types';
import { directory, getBytes, imageDirectory, imageKey, objectPath, readyGroups, MissingFile, type ImageSource } from '../_lib/distributor.ts';
import { active, hashKey, readBytes, recordKey, type Snapshot } from '../_lib/site-data.ts';

type Context = { env: { KV?: KVNamespace }; request: Request; next: () => Promise<Response> };
const unavailable = () => new Response('资料暂不可用', { status: 503, headers: { 'cache-control': 'no-store' } });
function json(bytes: ArrayBuffer | string, immutable = false) {
  return new Response(bytes, { headers: { 'content-type': 'application/json; charset=utf-8',
    'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate',
    'x-content-type-options': 'nosniff' } });
}
export async function onRequestGet(ctx: Context) {
  const path = new URL(ctx.request.url).pathname;
  const image = /^\/data\/images\/(standard|thumb|hd)\/([a-f0-9])\/([a-f0-9]{64})\.webp$/.exec(path);
  if (image) {
    try { return await serveImage(ctx.env.KV, image[1], image[2], image[3]); }
    catch { return unavailable(); }
  }
  const kv = ctx.env.KV;
  if (!kv) return ctx.next();
  const chunk = /^\/data\/v\/([a-f0-9]{10})\/((?:[\w-]+\/)*[\w-]+\.json)$/.exec(path);
  const pinned = /^\/data\/releases\/([1-9]\d{0,15})\/data\/market\/catalog\.json$/.exec(path);
  try {
    if (path === '/data/manifest.json' || path === '/data/market/catalog.json' || path === '/data/search-index.json') {
      const release = await active(kv);
      if (!release) return ctx.next();
      const m = release.manifest;
      if (path === '/data/manifest.json') return json(JSON.stringify(m));
      const hash = path === '/data/market/catalog.json' ? m.marketHash : m.fileHashes[String(m.files.searchIndex)];
      return json(await readBytes(kv, hash));
    }
    if (pinned || chunk) {
      const n = pinned ? Number(pinned[1]) : Number(await kv.get(hashKey(chunk![1])));
      if (!Number.isSafeInteger(n) || n < 1) return ctx.next();
      const snapshot = await kv.get<Snapshot>(recordKey(n), 'json');
      if (!snapshot || snapshot.manifest.releaseSequence !== n) return unavailable();
      const m = snapshot.manifest;
      if (chunk && (m.hash !== chunk[1] || !Object.hasOwn(m.fileHashes, chunk[2]))) return new Response(null, { status: 404 });
      return json(await readBytes(kv, chunk ? m.fileHashes[chunk[2]] : m.marketHash), true);
    }
    return ctx.next();
  } catch {
    // 清单读取失败交给客户端的已验证缓存。不可把旧数据作为指定版本返回。
    return unavailable();
  }
}

async function picture(body: Uint8Array<ArrayBuffer>, hash: string, size?: number) {
  if (!body.length || (size !== undefined && body.length !== size)) throw Error('图片长度不符');
  const digest = await crypto.subtle.digest('SHA-256', body);
  if (Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,'0')).join('') !== hash) throw Error('图片摘要不符');
  return new Response(body, { headers: { 'content-type': 'image/webp', 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } });
}

// 同一批图片复用短时就绪结果。节点已移除缓存目录时本次请求就重新探测。
const confirmed = new Map<string, { id: string; digest: string; dir: string; until: number }>();
async function serveImage(kv: KVNamespace | undefined, level: string, prefix: string, hash: string) {
  const snapshot = await active(kv);
  if (!kv || !snapshot) return unavailable();
  const n = snapshot.manifest.releaseSequence;
  const source = await kv.get<ImageSource>(imageKey(n), 'json');
  const path = `${prefix}/${hash}.webp`;
  // 旧 KV 快照没有分发清单，兼容代码先于资料上线的窗口。
  if (!source && n <= 7) return picture(await getBytes('https://xdata.pid.im', `images/${level}/${path}`, 4194304), hash);
  if (!source || source.ref.version !== `data-${n}`) return unavailable();
  const dir = directory(source.ref, source.protocol);
  const bucket = source.buckets[level + '/' + prefix];
  if (!bucket) return new Response(null, {status:404});
  const sizes = JSON.parse(new TextDecoder().decode(await readBytes(kv, bucket)));
  const size = sizes[hash];
  if (!Number.isSafeInteger(size) || size < 1 || size > 4194304) return new Response(null, {status:404});
  if (source.protocol === 2) {
    const group = 'online-' + level;
    for (const mirror of source.mirrors) {
      const key = group + '/' + mirror.root;
      try {
        const prior = confirmed.get(key);
        if (prior?.digest !== source.ref.sha256 || prior.id !== mirror.id || prior.until <= Date.now()) {
          if (!(await readyGroups(mirror, source.ref, fetch, true)).includes(group)) continue;
          confirmed.set(key, {id:mirror.id, digest:source.ref.sha256, dir, until:Date.now()+30000});
        }
        return await picture(await getBytes(mirror.root, objectPath(hash), size), hash, size);
      } catch { confirmed.delete(key); }
    }
    return unavailable();
  }
  // 仅兼容切换前已发布的 KV 路由，v2 失败不得回退到旧协议。
  for (const mirror of source.mirrors) {
    try {
      const read = async (base: string) => {
        try {
          const body = await getBytes(mirror.root, base + `images-${level}/${path}`, size);
          return await picture(body, hash, size);
        } catch (error) {
          if (!(error instanceof MissingFile)) throw error;
        }
      };
      const prior = confirmed.get(mirror.root);
      const cached = prior?.digest === source.ref.sha256 && prior.id === mirror.id && prior.until > Date.now() ? prior.dir : undefined;
      if (cached) {
        const hit = await read(cached);
        if (hit) return hit;
        confirmed.delete(mirror.root);
      }
      const current = await imageDirectory(mirror, source.ref);
      if (!current) continue;
      confirmed.set(mirror.root, {id:mirror.id, digest:source.ref.sha256, dir:current, until:Date.now()+30000});
      // 新版可能不再包含这张旧图，此时仅回查原版的固定路径。每个目录最多请求一次。
      for (const base of new Set([current, dir])) {
        if (base === cached) continue;
        const hit = await read(base);
        if (hit) return hit;
      }
    } catch { confirmed.delete(mirror.root); }
  }
  return unavailable();
}
