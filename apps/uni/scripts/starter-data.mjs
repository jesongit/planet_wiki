import { createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildWikiData, marketCatalog } from '../../../scripts/build-wiki-data.mjs';
import { restoreRecipes } from '../src/shared/recipe-index.ts';

// Recreate earlier release hashes from the very same inputs. Never assume that
// the game's revision number alone implies identical prices, indexes or chunks.
function previousHash({ manifest, inputs, priorContents }, revision) {
  const files = { ...manifest.files };
  delete files.cookingIndex;
  const bodies = new Map(priorContents);
  const oldHome = revision === 0;
  const omitted = oldHome ? ['creaturesIndex', 'neighborsIndex', 'cookingCalculator'] : revision === 1 ? ['cookingCalculator'] : [];
  for (const key of omitted) {
    bodies.delete(files[key]);
    delete files[key];
  }
  if (oldHome) {
    const home = JSON.parse(bodies.get(files.home));
    delete home.season;
    bodies.set(files.home, JSON.stringify(home));
  }
  const digest = createHash('sha256').update(JSON.stringify({ schemaVersion: manifest.schemaVersion, files }));
  for (const [name, body] of [...inputs, ...bodies]) digest.update(name + '\0').update(body).update('\0');
  return digest.digest('hex').slice(0, 10);
}

// 仅为已复核的线上详情生成差量。基底中任一原字段变化，便停止生成兼容补丁。
export function creaturePatch(body) {
  const rows = JSON.parse(body);
  const base = rows.map(({ fishPrice, hasUses, hasAppraisal, ...rest }) => rest);
  const baseHash = createHash('sha256').update(JSON.stringify(base)).digest('hex');
  if (baseHash !== 'fbc61510639ec4d3b76fc9c549aecd7264cc3b00df19ed1edb5460a15f3c4e8f') return;
  const delta = rows.map(({ id, fishPrice, hasUses, hasAppraisal }) => [id, fishPrice, Number(hasUses) + (hasAppraisal ? 2 : 0)]);
  return { baseHash, delta: deflateRawSync(JSON.stringify(delta), { level: 9 }).toString('base64') };
}

// 来信在友邻弹窗内打开，旧专题页只负责转跳。分包之间不互相加载数据。
const inline = new Set(['fieldCooking', 'fieldHomes', 'fieldHair', 'fieldUses', 'fieldSeason', 'fieldRecorder']);
const encode = text => deflateRawSync(text, { level: 9 }).toString('base64');
export function splitFieldStarter({ files }, contents) {
  const main = {}, field = {}, neighbors = {};
  const seen = new Set();
  for (const [key, name] of Object.entries(files)) {
    if (typeof name !== 'string' || !name.startsWith('field/')) continue;
    if (seen.has(name)) throw new Error(`重复内置专题 ${name}`);
    seen.add(name);
    const target = key === 'fieldFriends' ? neighbors : inline.has(key) ? main : field;
    target[name] = encode(contents.get(name));
  }
  if (!neighbors['field/friends.json']) throw new Error('缺少友邻来信专题');
  return { main, field, neighbors };
}

// 旧站搜索索引没有新图鉴。沿用发布索引中的拼音、别名和两端锚点，不内置整份索引。
export function entertainmentSearch(body) {
  const entries = JSON.parse(body).filter(row => row.kind === 'entertainment' ||
    (row.kind === 'page' && row.href === '/entertainment/'));
  return encode(JSON.stringify(entries));
}

// 商店和培育只由各自页面读取。友邻分享可直接打开赠礼，不依赖烹饪分包先加载。
export function splitCatalogStarter({ files }, contents) {
  const read = key => JSON.parse(contents.get(files[key]));
  const pack = (...keys) => Object.fromEntries(keys.map(key => [files[key], encode(contents.get(files[key]))]));
  const ids = new Set();
  for (const key of ['neighborsIndex', 'neighbors']) {
    for (const { prefs } of read(key)) {
      for (const gift of [...prefs.like, ...prefs.dislike]) {
        if (gift.href?.startsWith('/cooking/')) ids.add(gift.id);
      }
    }
  }
  const gifts = restoreRecipes(read('cookingIndex')).recipes.filter(r => ids.has(r.productId));
  if (ids.size !== new Set(gifts.map(r => r.productId)).size) throw new Error('友邻菜谱投影不完整');
  return {
    gardening: pack('cultivation'), shop: pack('shop'), cooking: pack('cookingIndex', 'cookingValue'),
    gifts: { 'gift-recipes.json': encode(JSON.stringify(gifts)) },
  };
}

export async function buildStarter() {
  const dir = fileURLToPath(new URL('../dist/starter/', import.meta.url));
  mkdirSync(dir, { recursive: true });
  const output = join(dir, 'starter.json');
  const market = await marketCatalog().text();
  await buildWikiData(join(dir, 'data'), 0, { versionOnly: true, onVersion(source) {
    const { manifest, contents } = source;
    const compatible = [0, 1, 2].map(revision => previousHash(source, revision));
    const { main, field, neighbors } = splitFieldStarter(manifest, contents);
    const compressed = { 'market/catalog.json': encode(market), ...main,
      'entertainment-search.json': entertainmentSearch(contents.get(manifest.files.searchIndex)) };
    for (const [pkg, files] of Object.entries(splitCatalogStarter(manifest, contents))) {
      writeFileSync(join(dir, `${pkg}.json`), JSON.stringify(files));
    }
    const keys = ['furnitureSets', 'appearanceSets', 'starseaTravel', 'consignmentCatalog', 'home', 'creaturesIndex', 'neighborsIndex', 'gardening',
      'furnitureIndex', 'appearanceIndex', 'loomix-shopping', 'achievements', 'actions', 'bazaar-shop',
      'gift-boxes', 'design-cards', 'planet-decorations', 'avatars', 'titles', 'building-blueprints', 'ground-designs', 'entertainment'];
    for (const key of keys) {
      const file = manifest.files[key];
      compressed[file] = encode(contents.get(file));
    }
    writeFileSync(join(dir, 'field.json'), JSON.stringify(field));
    writeFileSync(join(dir, 'neighbors.json'), JSON.stringify(neighbors));
    const text = JSON.stringify({ manifest, compatible, compressed, creaturePatch: creaturePatch(contents.get(manifest.files.creatures)) });
    writeFileSync(output, text);
    console.log(`主包内置 ${keys.length} 份图鉴及 ${inline.size} 份专题，${Buffer.byteLength(text)} 字节，专题分包 ${Object.keys(field).length} 份、友邻分包 ${Object.keys(neighbors).length} 份，兼容 ${compatible.join(' / ')}`);
  } });
  return output;
}
