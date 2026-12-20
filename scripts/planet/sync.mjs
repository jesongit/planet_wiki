import { parseArgs } from 'node:util';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { check, latest, readSnapshot, sha } from './source.mjs';
import { currentKey, prefix, hashKey, recordKey, blobKey } from '../../functions/_lib/site-data.ts';

// 只有已验签和转换成功的候选能进入写入路径。先上传内容并回读，最后追加就绪记录。
export async function publish(store, entry, { manifest, contents, market }) {
  const n = entry.sequence;
  const head = await store.first(prefix + 'ready:');
  const key = recordKey(n);
  check(!head || head >= key, '拒绝回退数据版本');
  const record = JSON.stringify({ id: entry.id, manifest });
  const existing = await store.get(key);
  check(!existing || existing === record, '同一序号的来源或转换结果已变化');
  const index = hashKey(manifest.hash);
  const sequence = await store.get(index);
  check(!sequence || sequence === String(n), '分片地址冲突');
  const blobs = new Map([[manifest.marketHash, market]]);
  for (const [name, hash] of Object.entries(manifest.fileHashes)) blobs.set(hash, contents.get(name));
  let written = 0;
  const jobs = [...blobs];
  async function stage() {
    while (jobs.length) {
      const [hash, text] = jobs.pop();
      check(sha(text) === hash, '候选文件摘要不匹配');
      const name = blobKey(hash);
      const old = await store.get(name);
      if (old === text) continue;
      check(old == null, '已有内容与摘要冲突');
      await store.put(name, text);
      check(await store.get(name) === text, '回读未通过，请重试');
      written++;
    }
  }
  await Promise.all(Array.from({ length: 4 }, stage));
  if (!sequence) await store.put(index, String(n));
  check(await store.get(index) === String(n), '分片索引尚未就绪');
  const current = await store.first(prefix + 'ready:');
  check(!current || current >= key, '已有更新版本');
  const prior = await store.get(key);
  check(!prior || prior === record, '数据序号冲突');
  if (!prior) await store.put(key, record);
  check(await store.get(key) === record, '就绪记录未通过回读');
  const active = await store.get(currentKey);
  if (active !== record) {
    check(!active || JSON.parse(active).manifest.releaseSequence < n, '拒绝覆盖同一或更高版本');
    await store.put(currentKey, record);
    check(await store.get(currentKey) === record, '当前版本未通过回读');
  }
  return { written, reused: blobs.size - written };
}
function cloudStore() {
  const { CLOUDFLARE_ACCOUNT_ID: account, PLANET_KV_ID: kv, CLOUDFLARE_API_TOKEN: token } = process.env;
  check([account,kv].every(v => /^[0-9a-f]{32}$/.test(v)) && token, '缺少指定的 Cloudflare 账户、KV 或令牌');
  async function api(path, body) {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/storage/kv/namespaces/${kv}/${path}`, {
      method: body === undefined ? 'GET' : 'PUT', body, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/octet-stream' },
      redirect: 'error', signal: AbortSignal.timeout(30000),
    });
    if (res.status === 404 && body === undefined && path.startsWith('values/')) return null;
    check(res.ok, `KV 请求失败 ${res.status}`);
    return res.text();
  }
  return {
    get: key => api('values/' + encodeURIComponent(key)),
    put: (key, value) => api('values/' + encodeURIComponent(key), value),
    async first(start) { return JSON.parse(await api('keys?limit=10&prefix=' + encodeURIComponent(start))).result[0]?.name; },
  };
}
export async function saveLocal(folder, entry, bundle) {
  const map = new Map();
  await publish({ get: key => map.get(key), put: (key,value) => map.set(key,value), first: () => undefined }, entry, bundle);
  await mkdir(folder, {recursive:true});
  await writeFile(resolve(folder,'kv.json'), JSON.stringify([...map].map(([key,value]) => ({key,value}))));
}
if (import.meta.main) {
  const { values } = parseArgs({ options: { publish: { type: 'boolean' }, check: { type: 'boolean' } } });
  const entry = await latest();
  console.log(`已验签 data-${entry.sequence} / ${entry.schemaVersion} / ${entry.sourceId}`);
  if (!values.check) {
    const { project } = await import('./project.mjs');
    const bundle = project(entry, await readSnapshot(entry));
    console.log(`网站数据 ${bundle.manifest.hash}，${bundle.contents.size} 份分片`);
    if (values.publish) console.log(await publish(cloudStore(), entry, bundle));
    else await saveLocal('.planet-audit/site-data', entry, bundle);
  }
}
