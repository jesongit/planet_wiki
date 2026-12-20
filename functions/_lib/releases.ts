import type { KVNamespace } from '@cloudflare/workers-types';
import { sha256Hex } from './crypto.ts';
import { assertCatalogShape } from './catalog.ts';
import { attachment, check, chunkPath, digest, imagePath, latest, packPath, parse, webFiles, type Files, type Picture } from './release-source.ts';

export interface ReleaseEnv { KV?: KVNamespace; PLANET_DATA_REPO?: string; PLANET_DATA_PUBLIC_KEY?: string }
export type Store = { kv: KVNamespace; repo: string; key: string; prefix: string };
type Entry = Awaited<ReturnType<typeof latest>>;
type Manifest = { hash: string; dataVersion: string; basePath: string; files: Record<string,string | string[]>; fileHashes: Record<string,string> };
export type Release = Entry & { files: Files; manifest: Manifest };
export async function releaseStore(env: ReleaseEnv): Promise<Store | undefined> {
  const { KV: kv, PLANET_DATA_REPO: repo, PLANET_DATA_PUBLIC_KEY: key } = env;
  if (kv && repo && key) return { kv, repo, key, prefix: `wiki:v1:${await sha256Hex(repo + ':' + key)}:` };
}
// KV lists lexicographically. An older writer can only append an older record, never overwrite the current pointer.
const record = (store: Store, n: number) => store.prefix + 'ready:' + String(Number.MAX_SAFE_INTEGER - n).padStart(16,'0');
const blob = (store: Store, hash: string) => store.prefix + 'json:' + hash;
const hot = new WeakMap<KVNamespace, { prefix: string; release?: Release; until: number; poll: number }>();
export async function current(store: Store, refresh = false) {
  let state = hot.get(store.kv);
  if (!state || state.prefix !== store.prefix) {
    state = { prefix: store.prefix, until: 0, poll: 0 };
    hot.set(store.kv, state);
  }
  if (refresh || state.until <= Date.now()) {
    const { keys } = await store.kv.list({ prefix: store.prefix + 'ready:', limit: 2 });
    for (const key of keys) {
      if (state.release && key.name >= record(store, state.release.sequence)) break;
      const value = await store.kv.get<Release>(key.name, 'json');
      if (value && (!state.release || state.release.sequence < value.sequence)) { state.release = value; break; }
    }
    state.until = Date.now() + 30000;
  }
  return state.release;
}
export async function pinned(store: Store, sequence: number) {
  return store.kv.get<Release>(record(store, sequence), 'json');
}
export async function byHash(store: Store, hash: string) {
  const seq = await store.kv.get(store.prefix + 'hash:' + hash);
  if (seq) return pinned(store, Number(seq));
}
export async function jsonBytes(store: Store, files: Files, path: string) {
  const f = files[path];
  check(f && path.endsWith('.json'));
  const cached = await store.kv.get(blob(store, f.sha256), 'arrayBuffer');
  if (!cached) return attachment(store.repo, f);
  const data = new Uint8Array(cached);
  check(data.length === f.size && await digest(data) === f.sha256);
  return data;
}
function validateManifest(m: any, files: Files, entry: Entry): asserts m is Manifest {
  check(m?.schemaVersion === 1 && m.dataVersion === entry.revisions[2] && /^[a-f0-9]{10}$/.test(m.hash) && m.basePath === `/data/v/${m.hash}`);
  check(typeof m.files.home === 'string' && Array.isArray(m.files.furnitureChunks) && Array.isArray(m.files.appearanceChunks));
  const names = new Set<string>();
  for (const [key, value] of Object.entries(m.files)) {
    check(key.endsWith('Chunks') ? Array.isArray(value) : typeof value === 'string');
    for (const name of Array.isArray(value) ? value : [value]) {
      const path = `${m.basePath.slice(1)}/${name}`;
      check(typeof name === 'string' && chunkPath.test(path) && files[path] && files[path].sha256 === m.fileHashes[name]);
      names.add(name);
    }
  }
  check(names.size === Object.keys(m.fileHashes).length && names.size === Object.keys(files).filter(p => chunkPath.test(p)).length);
}
function validateHome(home: any, official: any, sourceId: string) {
  check(official.schemaVersion === 1 && official.sourceId === sourceId && Array.isArray(home.homepageMetrics) && home.homepageMetrics.length > 0);
  check(JSON.stringify(home.homepageMetrics) === JSON.stringify(home.codexHubEntries));
  const pending = new Set(Object.keys(official.groups));
  for (const metric of home.homepageMetrics) {
    const rows = official.groups[metric.key];
    const ids = new Set<string>(metric.ids.split(','));
    const scores = JSON.parse(metric.scores);
    check(pending.delete(metric.key) && metric.total === ids.size && ids.size === Object.keys(rows).length);
    for (const id of ids) {
      const row = rows[id];
      check(typeof row?.item === 'string' && JSON.stringify(row.points) === JSON.stringify(scores[id] ?? 0));
    }
    if (['flowers','crop-variants'].includes(metric.key)) {
      for (const [id, kind, item] of JSON.parse(metric.aliases)) check(ids.delete(String(id)) && kind === 'codex' && rows[id].item === String(item));
      check(!ids.size);
    }
  }
  check(!pending.size);
}
function validateImages(data: any, files: Files) {
  check(data.schemaVersion === 1 && Object.keys(data.files).length > 0);
  for (const [path, p] of Object.entries(data.files as Record<string,Picture>)) {
    check(imagePath.test(path) && imagePath.test(p.member) && packPath.test(p.pack) && files[p.pack] && /^[a-f0-9]{64}$/.test(p.sha256));
    check(Number.isSafeInteger(p.offset) && p.offset >= 0 && Number.isSafeInteger(p.size) && p.size > 0 && p.size <= 8 * 1024 * 1024 && p.offset + p.size <= files[p.pack].size);
  }
}
// Checkpoint across requests so a full export does not require hundreds of subrequests in one invocation.
export async function advance(store: Store) {
  const { kv, repo, key, prefix } = store;
  const entry = await latest(repo, key);
  const old = await current(store, true);
  if (old) {
    check(entry.sequence > old.sequence || entry.id === old.id);
    if (entry.id === old.id) return;
    check(entry.journalVersion >= old.journalVersion && entry.revisions.every((v,i) => BigInt(v) >= BigInt(old.revisions[i])));
  }
  const stage = prefix + 'stage:' + entry.id;
  const progress = await kv.get<{ files: Files; next: number }>(stage, 'json');
  const files = progress?.files ?? await webFiles(repo, entry);
  const paths = Object.keys(files).filter(path => !packPath.test(path));
  let next = progress?.next ?? 0;
  const end = Math.min(next + 8, paths.length);
  while (next < end) {
    const path = paths[next++], file = files[path], name = blob(store, file.sha256);
    if (await kv.get(name, 'stream').then(async stream => { if (!stream) return false; await stream.cancel(); return true; })) continue;
    const data = await attachment(repo, file);
    const value = parse(data);
    check(value && typeof value === 'object');
    await kv.put(name, data);
  }
  if (next < paths.length) {
    await kv.put(stage, JSON.stringify({ files, next }), { expirationTtl: 86400 });
    return true;
  }
  const read = async (path: string) => parse(await jsonBytes(store, files, path));
  const manifest = await read('data/manifest.json');
  validateManifest(manifest, files, entry);
  const existing = await byHash(store, manifest.hash);
  if (existing) check(existing.files['data/manifest.json'].sha256 === files['data/manifest.json'].sha256);
  validateHome(await read(`${manifest.basePath.slice(1)}/${manifest.files.home}`), await read('official.json'), entry.sourceId);
  const search = await read('data/search-index.json');
  check(Array.isArray(search.rows) && search.rows.length > 0 && search.groups);
  assertCatalogShape(await read('data/market/catalog.json'));
  validateImages(await read('data/web-assets.json'), files);
  const release = { ...entry, files, manifest };
  const prior = await pinned(store, entry.sequence);
  check(!prior || prior.id === entry.id);
  if (!existing) await kv.put(prefix + 'hash:' + manifest.hash, String(entry.sequence));
  await kv.put(record(store, entry.sequence), JSON.stringify(release));
  const state = hot.get(kv);
  if (state && state.prefix === prefix && (!state.release || entry.sequence > state.release.sequence)) state.release = release;
}
export function scheduleUpdate(store: Store, waitUntil: (job: Promise<unknown>) => void) {
  const state = hot.get(store.kv);
  if (!state || state.poll > Date.now()) return;
  state.poll = Date.now() + 300000;
  waitUntil(advance(store).then(more => { if (more) state.poll = Date.now() + 5000; }).catch(() => console.warn('[wiki] candidate unavailable, keeping current release')));
}
