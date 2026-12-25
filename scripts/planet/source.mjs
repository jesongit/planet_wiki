import { check, discover, parse, sha, signed } from './distributor.mjs';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import Ajv from 'ajv/dist/2020.js';

export { check, sha };
const contract = name => readFileSync(new URL(`contract/${name}`, import.meta.url));
const publicKey = contract('signing.pub').toString().trim();
const schema = contract('catalog.schema.json');
export const schemaHash = sha(schema);
const ajv = new Ajv({ strict: false, ownProperties: true });
const validEntry = ajv.compile(JSON.parse(contract('manifest.schema.json')));
const catalog = JSON.parse(schema);
const validCatalog = ajv.compile(catalog);
const MiB = 1024 ** 2;
export async function latest(options = {}) {
  const source = await discover(options);
  const { value: info, hash: id } = signed(await source.download('planet-data.json', 65536), options.planetKey ?? publicKey);
  check(source.state.ref.version === `data-${info.sequence}`, '分发版本和资料序号不匹配');
  check(info.schemaVersion === catalog.version, `已验签 data-${info.sequence}，线上结构 ${info.schemaVersion}，需要 ${catalog.version}`);
  check(validEntry(info) && Number.isSafeInteger(info.sequence) && info.schemaSha256 === schemaHash,
    '入口结构或公开规范摘要不匹配');
  return { ...info, id, source };
}
export function validateData(data) {
  check(validCatalog(data), `领域数据无效 ${ajv.errorsText(validCatalog.errors)}`);
  return data;
}
export async function readSnapshot(entry) {
  const {download} = entry.source;
  const raw = await download('json/manifest.json', MiB, entry.branches.data);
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
      const bytes = await download('json/' + name, files[name].size, files[name]);
      data[name] = parse(bytes);
    }
  }
  await Promise.all(Array.from({ length: 5 }, load));
  return validateData(data);
}
