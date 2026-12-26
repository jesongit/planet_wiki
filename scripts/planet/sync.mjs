import { parseArgs } from 'node:util';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { check, latest, readSnapshot, sha } from './source.mjs';
import { imageKey } from '../../functions/_lib/distributor.ts';
import { currentKey, prefix, hashKey, recordKey, blobKey } from '../../functions/_lib/site-data.ts';

// 分桶保存已验签清单中的图片大小。路径自带摘要，无需在每次请求时下载整份分发清单。
export function imageIndex(source, images) {
  const groups = new Map();
  for (const row of Object.values(images.files)) {
    for (const level of ['standard', 'thumb', 'hd']) {
      const path = row[level];
      const file = source.files.get(`images-${level}/${path}`);
      check(file?.group === `online-${level}` && file.sha256 === path.slice(2, -5) && file.size <= 4194304, `图片不在分发清单或描述无效 ${path}`);
      const bucket = level + '/' + path[0];
      if (!groups.has(bucket)) groups.set(bucket, {});
      groups.get(bucket)[file.sha256] = file.size;
    }
  }
  const blobs = new Map(), buckets = {};
  for (const [name, sizes] of groups) {
    const text = JSON.stringify(sizes);
    buckets[name] = sha(text);
    blobs.set(buckets[name], text);
  }
  return { blobs, routes: { protocol: source.state.protocol, ref: source.state.ref, mirrors: source.mirrors, buckets } };
}

// 只有已验签和转换成功的候选能进入写入路径。先上传内容并回读，最后追加就绪记录。
export async function publish(store, entry, { manifest, contents, market, images }) {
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
  const blobs = new Map([[manifest.marketHash, market], ...(images?.blobs ?? [])]);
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
  if (images) {
    const name = imageKey(n);
    const routes = JSON.stringify(images.routes);
    if (await store.get(name) !== routes) await store.put(name, routes);
    check(await store.get(name) === routes, '图片索引尚未就绪');
  }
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
  await replaceFile(resolve(folder,'kv.json'), JSON.stringify([...map].map(([key,value]) => ({key,value}))));
}
async function replaceFile(path, text) {
  const tmp = path + '.' + process.pid + '.tmp';
  await writeFile(tmp, text);
  await rename(tmp, path);
}
const stateKey = 'planet:distributor:directory:v2';
export async function directoryCache(store, folder) {
  const path = resolve(folder, 'directory-v2.json');
  const read = (key, file) => store ? store.get(key) : readFile(file, 'utf8').catch(e => {
    if (e.code !== 'ENOENT') throw e;
  });
  const raw = await read(stateKey, path) ?? await read('planet:distributor:directory', resolve(folder, 'directory.json'));
  return {
    previous: raw ? JSON.parse(raw) : undefined,
    async remember(state) {
      const text = JSON.stringify(state);
      if (text === raw) return;
      if (store) {
        await store.put(stateKey, text);
        check(await store.get(stateKey) === text, '分发目录未通过回读');
      } else {
        await mkdir(folder, {recursive:true});
        await replaceFile(path, text);
      }
    },
  };
}
// 通知只限定目标。入口、节点和文件均由站点独立验签、探测，禁止按通知拼接下载地址。
export async function dispatchEntry(store, event, options = {}) {
  const payload = event?.client_payload;
  const {version, revision, sha256} = payload ?? {};
  const n = typeof version === 'string' && /^data-[1-9]\d*$/.test(version) && Number(version.slice(5));
  check(event?.action === 'planet-data-ready' && Number.isSafeInteger(n) &&
    Number.isSafeInteger(revision) && revision > 0 && typeof sha256 === 'string' &&
    /^[a-f0-9]{64}$/.test(sha256) && payload.protocol === 2 && payload.project === 'data' &&
    Object.keys(payload).length === 5, '无效的资料就绪通知');

  const active = await store.get(currentKey);
  if (active && JSON.parse(active).manifest.releaseSequence >= n) return;
  // 先只读旧目录，避免 discover 在通知匹配前持久化新状态。
  const { previous, remember } = await directoryCache(store, '.');
  const entry = await latest({ ...options, previous });
  const { state, online, mirrors } = entry.source;
  const ref = state.ref;
  if (entry.sequence > n || (ref.version === version && ref.revision > revision)) return;
  check(ref.version === version && ref.revision === revision && ref.sha256 === sha256,
    '通知与已验签的资料版本、修订或摘要不符');
  check(mirrors.some(m => m.id === 'xdata' && m.root === 'https://r2.pid.im' && online.includes(m.root)),
    'R2 尚未就绪');
  await remember(state);
  return entry;
}

async function sync(values) {
  const folder = '.planet-audit/site-data';
  const store = values.publish && !values.check ? cloudStore() : undefined;
  const entry = store && process.env.GITHUB_EVENT_NAME === 'repository_dispatch'
    ? await dispatchEntry(store, JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8')))
    : await latest(await directoryCache(store, folder));
  if (!entry) {
    console.log('资料已发布或通知已过期，跳过本次同步');
    return;
  }
  const {state, online} = entry.source;
  console.log(`分发目录 v2 r${state.revision} / ${state.ref.version} r${state.ref.revision} / ${state.ref.sha256} / ${online.join(', ')}`);
  console.log(`已验签 data-${entry.sequence} / ${entry.schemaVersion} / ${entry.sourceId}`);
  if (!values.check) {
    const { project } = await import('./project.mjs');
    const data = await readSnapshot(entry);
    const bundle = project(entry, data);
    bundle.images = imageIndex(entry.source, data['assets/images.json']);
    console.log(`网站数据 ${bundle.manifest.hash}，${bundle.contents.size} 份分片`);
    if (store) console.log(await publish(store, entry, bundle));
    else await saveLocal(folder, entry, bundle);
  }
}
if (import.meta.main) {
  const { values } = parseArgs({ options: { publish: { type: 'boolean' }, check: { type: 'boolean' } } });
  await sync(values);
}
