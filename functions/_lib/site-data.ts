import type { KVNamespace } from '@cloudflare/workers-types';

// 同一协议只追加完整快照。转换逻辑发生不兼容变化时需更换前缀。
export const prefix = 'planet:site:1:';
export const recordKey = (sequence: number) => prefix + 'ready:' + String(Number.MAX_SAFE_INTEGER - sequence).padStart(16, '0');
export const hashKey = (hash: string) => prefix + 'version:' + hash;
export const blobKey = (hash: string) => prefix + 'content:' + hash;
export interface Snapshot {
  id: string;
  manifest: {
    hash: string; releaseSequence: number; planetSchema: string; marketHash: string;
    files: Record<string, string | string[]>; fileHashes: Record<string,string>;
  };
}
export async function readBytes(kv: KVNamespace, hash: string) {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw Error('资料摘要无效');
  const body = await kv.get(blobKey(hash), 'arrayBuffer');
  if (!body) throw Error('资料暂未同步');
  const digest = await crypto.subtle.digest('SHA-256', body);
  if (Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2,'0')).join('') !== hash) throw Error('资料摘要不匹配');
  return body;
}
export const currentKey = prefix + 'active';
const recent = new WeakMap<KVNamespace, { until: number; value?: Snapshot }>();
export async function active(kv?: KVNamespace): Promise<Snapshot | undefined> {
  if (!kv) return;
  const cached = recent.get(kv);
  if (cached && cached.until > Date.now()) return cached.value;
  const value = await kv.get<Snapshot>(currentKey, 'json') ?? undefined;
  if (value && (!['1.2.0', '1.3.0', '1.4.0'].includes(value.manifest.planetSchema) || !Number.isSafeInteger(value.manifest.releaseSequence))) throw Error('当前资料尚未就绪');
  if (cached?.value && (!value || value.manifest.releaseSequence < cached.value.manifest.releaseSequence)) return cached.value;
  recent.set(kv, { value, until: Date.now() + 30000 });
  return value;
}
export async function marketData(kv: KVNamespace | undefined, kind: 'market' | 'consignment') {
  const snapshot = await active(kv);
  if (!kv || !snapshot) return;
  const { files, fileHashes, marketHash } = snapshot.manifest;
  const hash = kind === 'market' ? marketHash : fileHashes[String(files.consignmentCatalog)];
  return JSON.parse(new TextDecoder().decode(await readBytes(kv, hash)));
}
