import type { KVNamespace } from '@cloudflare/workers-types';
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
  const image = /^\/data\/images\/(?:standard|thumb|hd)\/[a-f0-9]\/([a-f0-9]{64})\.webp$/.exec(path);
  if (image) {
    try {
      // 图片只走固定的公开镜像，不转发访客的请求头、查询参数或凭据。
      const source = await fetch('https://xdata.pid.im' + path.slice(5), {
        redirect: 'follow', headers: { accept: 'image/webp' }, signal: AbortSignal.timeout(12000),
      });
      if (source.status === 404) return new Response(null, { status: 404 });
      const declaredSize = Number(source.headers.get('content-length'));
      const sourceOrigin = source.url ? new URL(source.url).origin : undefined;
      if (!source.ok || (sourceOrigin && sourceOrigin !== 'https://xdata.pid.im')
        || (Number.isFinite(declaredSize) && declaredSize > 4194304)) return unavailable();
      const body = await source.arrayBuffer();
      if (!body.byteLength || body.byteLength > 4194304) return unavailable();
      const hash = await crypto.subtle.digest('SHA-256', body);
      if (Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('') !== image[1]) return unavailable();
      return new Response(body, { headers: { 'content-type': 'image/webp', 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } });
    } catch { return unavailable(); }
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
