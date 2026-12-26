import { createHash, createPublicKey, verify } from 'node:crypto';
import { allowedRoot, directory, getBytes, readyGroups, objectPath } from '../../functions/_lib/distributor.ts';

const signingKey = '1F/dBB/QXKyfeOp6SrMnNMTTJ6qXBg2L6SdBTkp8OmQ=';
const raw = 'https://raw.githubusercontent.com/jesongit/distributor/dist';
const initial = ['https://cdn.pid.im', 'https://cdn.posase.net', 'https://r2.pid.im', raw];
export const sha = input => createHash('sha256').update(input).digest('hex');
export const parse = bytes => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
export function check(ok, message) { if (!ok) throw Error(message); }
function decode(text) {
  check(typeof text === 'string', '签名字段无效');
  const bytes = Buffer.from(text, 'base64');
  check(bytes.toString('base64') === text, 'Base64 编码不规范');
  return bytes;
}
export function signed(bytes, key, distributor = false) {
  const envelope = parse(bytes);
  if (distributor) check(envelope.key_id === sha(decode(key)).slice(0,16), '分发公钥标识不符');
  const payload = decode(envelope.payload);
  const pub = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: decode(key).toString('base64url') }, format: 'jwk' });
  check(verify(null, payload, pub, decode(envelope.signature)), '入口签名不匹配');
  return { value: parse(payload), hash: sha(payload) };
}

const api = 'api/v2/';
const required = ['metadata', 'online-json', 'online-standard', 'online-thumb', 'online-hd'];
async function catalog(root, key, request) {
  const {value, hash} = signed(await getBytes(root, api + 'catalog.json', 1024 ** 2, request, 6000), key, true);
  const {protocol, kind, revision, projects, nodes} = value;
  check(protocol === 2 && kind === 'catalog' && Number.isSafeInteger(revision) && revision > 0 &&
    Array.isArray(projects) && Array.isArray(nodes), '分发目录无效');
  return {root, hash, revision, projects, nodes};
}

function endpoints(nodes) {
  const addresses = new Set(), mirrors = [];
  for (const node of nodes.filter(n => n.enabled === true).sort((a,b) => a.priority - b.priority)) {
    const {dual, ipv4, ipv6, raw: github} = node.endpoints ?? {};
    if (node.type === 'github') {
      if (github === raw) addresses.add(raw);
      continue;
    }
    if (!['agent','s3'].includes(node.type)) continue;
    for (const address of [dual, ipv4, ipv6]) {
      const root = typeof address === 'string' && address.replace(/\/+$/, '');
      if (!allowedRoot(root)) continue;
      addresses.add(root);
      if (Array.isArray(node.projects) && node.projects.includes('data') && !mirrors.some(m => m.root === root)) {
        const groups = node.v2_groups?.data;
        if (groups !== undefined && !Array.isArray(groups)) continue;
        mirrors.push({id: node.id, root, groups: groups?.length ? groups : undefined});
      }
    }
  }
  return { addresses: [...addresses], mirrors };
}

async function first(candidates, load) {
  const errors = [];
  for (const item of candidates) {
    try { return await load(item); }
    catch (e) { errors.push((item.root ?? item) + ' ' + e.message); }
  }
  throw Error(errors.join('；') || '没有可用来源');
}

function indexParts(groups) {
  const seen = new Set(), parts = [];
  let budget = 24 * 1024 ** 2;
  for (const {id, indexes} of groups) {
    check(!seen.has(id) && Array.isArray(indexes) && indexes.length, '分发资源组无效或重复');
    seen.add(id);
    if (!required.includes(id)) continue;
    let prior;
    for (const {prefix, sha256, size} of indexes) {
      check(typeof prefix === 'string' && /^[a-f0-9]{0,64}$/.test(prefix) &&
        (prior === undefined || (prefix > prior && !prefix.startsWith(prior))) &&
        typeof sha256 === 'string' && /^[a-f0-9]{64}$/.test(sha256) &&
        Number.isSafeInteger(size) && size > 0 && size <= 524288 && (budget -= size) >= 0 &&
        parts.length < 50000, '分发索引描述无效');
      parts.push({id, prefix, sha256, size});
      prior = prefix;
    }
  }
  check(required.every(id => seen.has(id)), '缺少分发资源组');
  return parts;
}

async function fileIndex(ref, roots, key, request) {
  const parts = await first(roots, async root => {
    const {value, hash} = signed(await getBytes(root, api + ref.path, 24 * 1024 ** 2, request, 30000), key, true);
    check(hash === ref.sha256 && value.protocol === 2 && value.kind === 'release' && value.project === ref.project &&
      value.version === ref.version && value.revision === ref.revision && Array.isArray(value.groups), '分发清单与目录不符');
    return indexParts(value.groups);
  });
  const files = new Map(), sizes = new Map();
  async function load() {
    while (parts.length) {
      const {id, prefix, sha256, size} = parts.pop();
      const rows = await first(roots, async root => {
        const bytes = await getBytes(root, api + 'projects/data/index/' + sha256 + '.json', size, request, 30000);
        check(bytes.length === size && sha(bytes) === sha256, '分发索引校验失败');
        return parse(bytes);
      });
      check(Array.isArray(rows) && rows.length > 0 && rows.length <= 1024, '分发索引条数无效');
      let previous = '';
      for (const file of rows) {
        const {path, size, sha256} = file;
        check(typeof path === 'string' && path.split('/').every(part => /^[\w-][\w.-]*$/.test(part)) &&
          path > previous && sha(path).startsWith(prefix) && !files.has(path) && files.size < 50000 &&
          Number.isSafeInteger(size) && size > 0 && typeof sha256 === 'string' && /^[a-f0-9]{64}$/.test(sha256) &&
          (!sizes.has(sha256) || sizes.get(sha256) === size), '分发文件描述无效或重复');
        files.set(path, {size, sha256, group:id});
        sizes.set(sha256, size);
        previous = path;
      }
    }
  }
  await Promise.all(Array.from({length: 5}, load));
  return files;
}

export async function discover({request = fetch, key = signingKey, bootstrap = initial, previous, remember} = {}) {
  const roots = [...new Set([...bootstrap, ...(previous?.addresses ?? [])])].filter(r => allowedRoot(r) || r === raw);
  const results = await Promise.allSettled(roots.map(root => catalog(root, key, request)));
  const valid = results.filter(r => r.status === 'fulfilled').map(r => r.value).sort((a,b) => b.revision - a.revision);
  check(valid.length, '无有效分发目录 ' + results.map(r => r.reason?.message).join('；'));
  const { revision, hash, projects, nodes } = valid[0];
  // 跨协议仅继承业务序号下限。v2 项目修订跨业务版本单调递增。
  const prior = previous?.protocol === 2 ? previous : undefined;
  check(!prior || revision >= prior.revision, '分发目录修订回退');
  check(valid.every(d => d.revision !== revision || d.hash === hash)
    && (prior?.revision !== revision || prior.hash === hash), '分发目录同修订冲突');
  const data = projects.filter(p => p.id === 'data');
  check(data.length === 1 && data[0].enabled === true && data[0].latest, '星笺资料未启用或尚未发布');
  const ref = data[0].latest;
  directory(ref, 2);
  if (previous?.ref) check(Number(ref.version.slice(5)) >= Number(previous.ref.version.slice(5)), '项目版本回退');
  if (prior) check(ref.revision > prior.ref.revision || (ref.revision === prior.ref.revision &&
    ref.version === prior.ref.version && ref.sha256 === prior.ref.sha256), '项目修订回退或冲突');
  const { addresses, mirrors } = endpoints(nodes);
  const state = {protocol:2, revision, hash, addresses, ref};
  await remember?.(state);
  const status = await Promise.all(mirrors.map(m => readyGroups(m, ref, request).catch(() => [])));
  const byGroup = new Map(required.map(id => [id, mirrors.filter((_,i) => status[i].includes(id)).map(m => m.root)]));
  for (const [id, available] of byGroup) check(available.length, '没有就绪的资料镜像 ' + id);
  const online = mirrors.filter((_,i) => required.every(id => status[i].includes(id))).map(m => m.root);
  const catalogs = [...new Set([...valid.map(v => v.root), ...mirrors.filter((_,i) => status[i].length).map(m => m.root)])];
  const files = await fileIndex(ref, catalogs, key, request);
  async function download(path, limit, expected) {
    const file = files.get(path);
    check(file && file.group === (path === 'planet-data.json' ? 'metadata' : 'online-json') &&
      file.size <= limit && (!expected || (expected.sha256 === file.sha256 &&
      (expected.size === undefined || expected.size === file.size))), '分发清单摘要或大小不符 ' + path);
    return first(byGroup.get(file.group), async root => {
      const bytes = await getBytes(root, objectPath(file.sha256), file.size, request, 30000);
      check(bytes.length === file.size && sha(bytes) === file.sha256, '文件校验失败 ' + path);
      return bytes;
    });
  }
  return {state, mirrors, online, files, download};
}
