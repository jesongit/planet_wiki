// Only signed descriptors can select a GitHub attachment. Never forward request headers.
export interface Attachment { tag: string; name: string; sha256: string; size: number }
export interface Picture { member: string; pack: string; offset: number; size: number; sha256: string }
export type Files = Record<string, Attachment>;
export const imagePath = /^assets\/(?:[\w-][\w.-]*\/)*[\w-][\w.-]*\.(?:png|jpe?g|webp|gif|avif)$/;
export const chunkPath = /^data\/v\/[0-9a-f]{10}\/(?:[\w-]+\/)*[\w-]+\.json$/;
export const packPath = /^data\/assets\/[a-f0-9]{2}\.zip$/;
export const fixed = ['data/manifest.json','data/search-index.json','data/market/catalog.json','data/web-assets.json','official.json'];
const MiB = 1024 * 1024;
const allowed = new Set(['github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com', 'github-releases.githubusercontent.com', 'gh.pid.im']);
export function check(ok: unknown): asserts ok { if (!ok) throw Error('资料校验失败'); }
export const parse = (bytes: Uint8Array) => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
export async function digest(bytes: Uint8Array<ArrayBuffer>) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2,'0')).join('');
}
function decode(s: string) {
  const raw = atob(s);
  check(btoa(raw) === s);
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
function descriptor(file: Attachment, sequence: number, size: number) {
  check(file?.tag === `data-${sequence}` && /^[a-f0-9]{64}$/.test(file.sha256) && Number.isSafeInteger(file.size) && file.size > 0 && file.size <= size);
}
class TransportError extends Error {}
async function transfer(address: string, limit: number, range?: string) {
  let url = new URL(address);
  const signal = AbortSignal.timeout(8000);
  for (let i = 0; i <= 4; i++) {
    check(url.protocol === 'https:' && !url.username && !url.password && !url.port && allowed.has(url.hostname));
    const res = await fetch(url, { redirect: 'manual', signal, headers: range ? { Range: range } : {} }).catch(() => { throw new TransportError(); });
    if (res.status !== 200 && !(range && res.status === 206)) {
      await res.body?.cancel();
      if ([301,302,303,307,308].includes(res.status) && res.headers.has('location')) {
        url = new URL(res.headers.get('location')!, url); continue;
      }
      throw new TransportError();
    }
    const reader = res.body?.getReader();
    check(reader);
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      check(Number(res.headers.get('content-length')) <= limit);
      while (true) {
        const { done, value } = await reader.read().catch(() => { throw new TransportError(); });
        if (done) break;
        size += value.length;
        check(size <= limit);
        chunks.push(value);
      }
    } finally { await reader.cancel().catch(() => {}); }
    const bytes = new Uint8Array(size);
    let pos = 0;
    for (const chunk of chunks) { bytes.set(chunk, pos); pos += chunk.length; }
    return { bytes, partial: res.status === 206, contentRange: res.headers.get('content-range') };
  }
  throw Error('重定向过多');
}
async function download(repo: string, suffix: string, limit: number, range?: string) {
  check(/^[\w-]+\/[\w-][\w.-]*$/.test(repo) && !repo.includes('..'));
  const url = `https://github.com/${repo}/releases/${suffix}`;
  try { return await transfer(url, limit, range); }
  catch (err) {
    if (!(err instanceof TransportError)) throw err;
    return transfer('https://gh.pid.im/' + url, limit, range);
  }
}
export async function attachment(repo: string, file: Attachment, picture?: Picture) {
  const range = picture && `${picture.offset}-${picture.offset + picture.size - 1}`;
  const { bytes, partial, contentRange } = await download(repo, `download/${file.tag}/${file.name}`, file.size, range && `bytes=${range}`);
  if (partial) check(contentRange === `bytes ${range}/${file.size}`);
  else check(bytes.length === file.size && await digest(bytes) === file.sha256);
  if (!picture) return bytes;
  const data = partial ? bytes : bytes.slice(picture.offset, picture.offset + picture.size);
  check(data.length === picture.size && await digest(data) === picture.sha256);
  return data;
}
export async function latest(repo: string, key: string) {
  const entry = parse((await download(repo, 'latest/download/planet-data.json', 65536)).bytes);
  const payload = decode(entry.payload);
  const pub = await crypto.subtle.importKey('raw', decode(key), 'Ed25519', false, ['verify']);
  check(await crypto.subtle.verify('Ed25519', pub, decode(entry.signature), payload));
  const { sequence, sourceId, journalVersion, game, web } = parse(payload);
  check(Number.isSafeInteger(sequence) && sequence > 0 && typeof sourceId === 'string' && sourceId.trim() && Number.isSafeInteger(journalVersion) && journalVersion > 0 && web?.schemaVersion === 1);
  const resource = game.resourceRevision ?? game.revision;
  const revisions = [game.revision ?? resource, resource, game.dataRevision ?? resource].map(String);
  check(revisions.every(v => /^\d{1,18}$/.test(v)));
  descriptor(web.index, sequence, MiB);
  check(web.index.name === 'index-web.json');
  return { sequence: sequence as number, sourceId: sourceId as string, journalVersion: journalVersion as number, revisions, index: web.index as Attachment, id: await digest(payload) };
}
export async function webFiles(repo: string, entry: Awaited<ReturnType<typeof latest>>): Promise<Files> {
  const { schemaVersion, files } = parse(await attachment(repo, entry.index));
  check(schemaVersion === 1 && Object.keys(files).length <= 997 && fixed.every(path => Object.hasOwn(files, path)));
  for (const [path, f] of Object.entries(files as Files)) {
    const pack = packPath.test(path);
    check(pack || fixed.includes(path) || chunkPath.test(path));
    descriptor(f, entry.sequence, (pack ? 32 : 16) * MiB);
    check(/^web-[a-zA-Z0-9][\w.-]{0,199}$/.test(f.name) && !f.name.includes('..') && f.name.endsWith(pack ? '.zip' : '.json'));
  }
  return files;
}
