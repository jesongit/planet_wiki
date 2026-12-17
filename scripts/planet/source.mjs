import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import Ajv from 'ajv/dist/2020.js';

export const origin = 'https://xdata.pid.im';
export const sha = input => createHash('sha256').update(input).digest('hex');
const contract = name => readFileSync(new URL(`contract/${name}`, import.meta.url));
const publicKey = contract('signing.pub').toString().trim();
const schema = contract('catalog.schema.json');
export const schemaHash = sha(schema);
const ajv = new Ajv({ strict: false, ownProperties: true });
const validEntry = ajv.compile(JSON.parse(contract('manifest.schema.json')));
const catalog = JSON.parse(schema);
const validCatalog = ajv.compile(catalog);
const MiB = 1024 ** 2;
const parse = bytes => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
export function check(ok, message) { if (!ok) throw Error(message); }
function decode(text, limit) {
  check(typeof text === 'string' && text.length <= limit, '签名字段无效');
  const bytes = Buffer.from(text, 'base64');
  check(bytes.toString('base64') === text, 'Base64 编码不规范');
  return bytes;
}
async function get(path, limit, request) {
  const response = await request(origin + path, { redirect: 'error', signal: AbortSignal.timeout(30000), cache: 'no-store' });
  check(response.status === 200 && !response.redirected && response.body, `R2 请求失败 ${response.status} ${path}`);
  let size = 0;
  const parts = [];
  for await (const part of response.body) {
    size += part.length;
    check(size <= limit, `文件过大 ${path}`);
    parts.push(part);
  }
  return Buffer.concat(parts);
}
export async function latest(request = fetch, signingKey = publicKey) {
  const entry = parse(await get('/planet-data.json', 65536, request));
  const payload = decode(entry.payload, 65536);
  const key = await crypto.subtle.importKey('raw', decode(signingKey, 44), 'Ed25519', false, ['verify']);
  check(await crypto.subtle.verify('Ed25519', key, decode(entry.signature, 88), payload), 'R2 入口签名不匹配');
  const info = parse(payload);
  check(info.schemaVersion === catalog.version, `已验签 data-${info.sequence}，线上结构 ${info.schemaVersion}，需要 ${catalog.version}`);
  check(validEntry(info) && Number.isSafeInteger(info.sequence) && info.schemaSha256 === schemaHash,
    '入口结构或公开规范摘要不匹配');
  return { ...info, id: sha(payload) };
}
export function validateData(data) {
  check(validCatalog(data), `领域数据无效 ${ajv.errorsText(validCatalog.errors)}`);
  return data;
}
export async function readSnapshot(entry, request = fetch) {
  const prefix = `/releases/data-${entry.sequence}/`;
  const raw = await get(prefix + 'manifest.json', MiB, request);
  check(sha(raw) === entry.branches.data.sha256, '清单摘要不匹配');
  const { files, schemaVersion, sourceId, game } = parse(raw);
  check(schemaVersion === entry.schemaVersion && sourceId === entry.sourceId && isDeepStrictEqual(game, entry.game), '清单和签名来源不一致');
  const paths = Object.keys(catalog.properties);
  check(isDeepStrictEqual(Object.keys(files).sort(), [...paths].sort()), '清单文件集合不符');
  let limit = 64 * MiB;
  for (const name of paths) {
    const { size, sha256 } = files[name];
    check(Number.isSafeInteger(size) && size > 0 && size <= 16 * MiB && /^[0-9a-f]{64}$/.test(sha256) && (limit -= size) >= 0, `清单描述无效 ${name}`);
  }
  const data = {};
  async function load() {
    while (paths.length) {
      const name = paths.pop();
      const { size, sha256 } = files[name];
      const bytes = await get(prefix + name, size, request);
      check(bytes.length === size && sha(bytes) === sha256, `文件校验失败 ${name}`);
      data[name] = parse(bytes);
    }
  }
  await Promise.all(Array.from({ length: 5 }, load));
  return validateData(data);
}
