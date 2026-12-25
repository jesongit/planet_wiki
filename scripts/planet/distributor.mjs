import { createHash, createPublicKey, verify } from 'node:crypto';
import { allowedRoot, directory, getBytes, ready } from '../../functions/_lib/distributor.ts';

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

async function pair(root, key, request) {
  const read = async name => signed(await getBytes(root, 'api/v1/' + name + '.json', 1024 ** 2, request, 6000), key, true);
  for (let i = 0; i < 2; i++) {
    const [{value: projects, hash}, {value: nodes, hash: digest}] = await Promise.all([read('projects'), read('nodes')]);
    if (nodes.revision !== projects.revision || projects.nodes_sha256 !== digest) continue;
    check(Number.isSafeInteger(projects.revision) && projects.revision > 0, '目录修订无效');
    return { root, hash, revision: projects.revision, projects: projects.projects, nodes: nodes.nodes };
  }
  throw Error('分发目录不匹配');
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
        mirrors.push({id: node.id, root});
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

export async function discover({request = fetch, key = signingKey, bootstrap = initial, previous, remember} = {}) {
  const roots = [...new Set([...bootstrap, ...(previous?.addresses ?? [])])].filter(r => allowedRoot(r) || r === raw);
  const results = await Promise.allSettled(roots.map(root => pair(root, key, request)));
  const valid = results.filter(r => r.status === 'fulfilled').map(r => r.value).sort((a,b) => b.revision - a.revision);
  check(valid.length, '无有效分发目录 ' + results.map(r => r.reason?.message).join('；'));
  const { revision, hash, projects, nodes } = valid[0];
  check(!previous || revision >= previous.revision, '分发目录修订回退');
  check(valid.every(d => d.revision !== revision || d.hash === hash)
    && (previous?.revision !== revision || previous.hash === hash), '分发目录同修订冲突');
  const ref = projects.find(p => p.id === 'data' && p.enabled === true)?.latest;
  check(ref, '星笺资料未启用或尚未发布');
  const dir = directory(ref);
  const prior = previous?.ref;
  if (prior) {
    check(BigInt(ref.version.slice(5)) >= BigInt(prior.version.slice(5)), '项目版本回退');
    if (ref.version === prior.version) check(ref.revision > prior.revision ||
      (ref.revision === prior.revision && ref.sha256 === prior.sha256), '项目修订回退或冲突');
  }
  const { addresses, mirrors } = endpoints(nodes);
  const state = {revision, hash, addresses, ref};
  await remember?.(state);
  const status = await Promise.all(mirrors.map(m => ready(m, ref, request).catch(() => false)));
  const online = mirrors.filter((_,i) => status[i]).map(m => m.root);
  check(online.length, '没有就绪的资料镜像');
  const catalogs = valid.map(v => v.root);
  const candidates = [
    ...online.map(root => ({root, path: dir + 'manifest.json'})),
    ...catalogs.map(root => ({root, path: 'api/v1/' + ref.path})),
  ];
  const files = await first(candidates, async ({root, path}) => {
    const {value, hash} = signed(await getBytes(root, path, 24 * 1024 ** 2, request, 30000), key, true);
    check(hash === ref.sha256 && value.schema_version === 1 && value.project === ref.project &&
      value.version === ref.version && value.revision === ref.revision, '分发清单与目录不符');
    const files = new Map();
    for (const f of value.files) {
      check(typeof f.path === 'string' && !files.has(f.path) && Number.isSafeInteger(f.size) && f.size > 0 &&
        /^[a-f0-9]{64}$/.test(f.sha256), '分发文件描述无效或重复');
      files.set(f.path, f);
    }
    return files;
  });
  async function download(path, limit, expected) {
    check(path.split('/').every(part => /^[\w-][\w.-]*$/.test(part)), '资料文件路径无效');
    const file = files.get(path);
    check(file && file.size <= limit && (!expected || (expected.sha256 === file.sha256 &&
      (expected.size === undefined || expected.size === file.size))), '分发清单摘要或大小不符 ' + path);
    return first(online, async root => {
      const bytes = await getBytes(root, dir + path, file.size, request, 30000);
      check(bytes.length === file.size && sha(bytes) === file.sha256, '文件校验失败 ' + path);
      return bytes;
    });
  }
  return {state, mirrors, online, files, download};
}
