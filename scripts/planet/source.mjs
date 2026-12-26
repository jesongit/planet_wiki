import { check, discover, parse, sha, signed } from './distributor.mjs';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import Ajv from 'ajv/dist/2020.js';

export { check, sha };
const contract = name => readFileSync(new URL(`contract/${name}`, import.meta.url));
const publicKey = contract('signing.pub').toString().trim();
const ajv = new Ajv({ strict: false, ownProperties: true });
// 按签名声明的版本选择固定规范，旧版清单和分片仍用原始规范严格校验。
const contracts = new Map(['', '1.3.0/', '1.4.0/'].map(folder => {
  const schema = contract(folder + 'catalog.schema.json');
  const catalog = JSON.parse(schema);
  const manifest = JSON.parse(contract(folder + 'manifest.schema.json'));
  check(catalog.version === manifest.version, '资料规范版本不一致');
  return [catalog.version, {
    hash: sha(schema), paths: Object.keys(catalog.properties),
    validEntry: ajv.compile(manifest), validCatalog: ajv.compile(catalog),
  }];
}));
export const schemaHash = contracts.get('1.2.0').hash;
const MiB = 1024 ** 2;
export async function latest(options = {}) {
  const source = await discover(options);
  const { value: info, hash: id } = signed(await source.download('planet-data.json', 65536), options.planetKey ?? publicKey);
  check(source.state.ref.version === `data-${info.sequence}`, '分发版本和资料序号不匹配');
  const rules = contracts.get(info.schemaVersion);
  check(rules, `已验签 data-${info.sequence}，不支持线上结构 ${info.schemaVersion}`);
  check(rules.validEntry(info) && Number.isSafeInteger(info.sequence) && info.schemaSha256 === rules.hash,
    '入口结构或公开规范摘要不匹配');
  return { ...info, id, source };
}
export function validateData(data, version = data['assets/images.json']?.schemaVersion) {
  const { validCatalog } = contracts.get(version) ?? {};
  check(validCatalog, '不支持的资料规范');
  check(validCatalog(data), `领域数据无效 ${ajv.errorsText(validCatalog.errors)}`);
  return data;
}
export async function readSnapshot(entry) {
  const {download} = entry.source;
  const raw = await download('json/manifest.json', MiB, entry.branches.data);
  const { files, schemaVersion, sourceId, game } = parse(raw);
  check(schemaVersion === entry.schemaVersion && sourceId === entry.sourceId && isDeepStrictEqual(game, entry.game), '清单和签名来源不一致');
  const paths = [...contracts.get(schemaVersion).paths];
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
  return validateData(data, schemaVersion);
}
