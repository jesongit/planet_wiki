// 同步脚本和 Pages 共用相同的出口限制。仅允许已批准的 HTTPS 域名和安全路径前缀。
export function allowedRoot(root: string) {
  return typeof root === 'string' && /^https:\/\/(?:[a-z0-9-]+\.)+(?:pid\.im|posase\.net)(?:\/[\w-][\w.-]*)*$/.test(root);
}
export type Reference = { project: string; version: string; revision: number; sha256: string; path: string };
export type Mirror = { id: string; root: string };
export type ImageSource = { ref: Reference; mirrors: Mirror[]; buckets: Record<string,string> };
export const imageKey = (sequence: number) => 'planet:distributor:images:' + sequence;

export function directory(ref: Reference) {
  if (ref.project !== 'data' || typeof ref.version !== 'string' || !/^data-[1-9]\d*$/.test(ref.version)
    || !Number.isSafeInteger(Number(ref.version.slice(5))) || !Number.isSafeInteger(ref.revision)
    || ref.revision < 1 || typeof ref.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(ref.sha256)
    || ref.path !== `projects/data/${ref.version}/r${ref.revision}.json`) throw Error('资料版本引用无效');
  return ref.path.slice(0, ref.path.lastIndexOf('/') + 1);
}

const blocked = new Map<string, number>();
export class MissingFile extends Error {}
export async function getBytes(root: string, path: string, limit: number, request = fetch, timeout = 12000) {
  if ((blocked.get(root) ?? 0) > Date.now()) throw Error('节点限流中');
  const res = await request(root + '/' + path, {
    redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(timeout), cache: 'no-store',
  });
  if (res.status === 429) {
    const retry = res.headers.get('retry-after') ?? '60';
    const until = /^\d+$/.test(retry) ? Date.now() + Number(retry) * 1000 : Date.parse(retry);
    blocked.set(root, Number.isFinite(until) ? until : Date.now() + 60000);
  }
  if (res.status !== 200 || res.redirected || !res.body) {
    await res.body?.cancel();
    const Failure = res.status === 404 || res.status === 410 ? MissingFile : Error;
    throw new Failure(`请求失败 ${res.status} ${path}`);
  }
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) throw Error(`文件过大 ${path}`);
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  const bytes = new Uint8Array(size);
  let pos = 0;
  for (const chunk of chunks) { bytes.set(chunk, pos); pos += chunk.length; }
  return bytes;
}

async function nodeReference({ root, id }: Mirror, request: typeof fetch): Promise<Reference | undefined> {
  if (!allowedRoot(root) || typeof id !== 'string' || !id) return;
  const bytes = await getBytes(root, 'status.json', 256 * 1024, request, 5000);
  const status = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (status.id === id) return status.projects?.data;
}

export async function ready(mirror: Mirror, ref: Reference, request = fetch) {
  const actual = await nodeReference(mirror, request);
  return actual?.project === ref.project && actual.version === ref.version
    && actual.revision === ref.revision && actual.sha256 === ref.sha256 && actual.path === ref.path;
}

// 仅供按内容摘要寻址的图片使用。节点升级只能改变查找目录，不能改变本站授权的图片及校验值。
export async function imageDirectory(mirror: Mirror, ref: Reference) {
  const actual = await nodeReference(mirror, fetch);
  if (!actual) return;
  const dir = directory(actual);
  if (actual.version === ref.version) {
    if (actual.revision < ref.revision || (actual.revision === ref.revision && actual.sha256 !== ref.sha256)) return;
  } else if (Number(actual.version.slice(5)) < Number(ref.version.slice(5))) return;
  return dir;
}
