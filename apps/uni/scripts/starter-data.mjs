import { createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildWikiData, marketCatalog } from '../../../scripts/build-wiki-data.mjs';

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

export async function buildStarter() {
  const dir = fileURLToPath(new URL('../dist/starter/', import.meta.url));
  mkdirSync(dir, { recursive: true });
  const output = join(dir, 'starter.json');
  const market = await marketCatalog().text();
  await buildWikiData(join(dir, 'data'), 0, { versionOnly: true, onVersion(source) {
    const { manifest, contents } = source;
    const compatible = [0, 1, 2].map(revision => previousHash(source, revision));
    const encode = text => deflateRawSync(text, { level: 9 }).toString('base64');
    const compressed = { 'market/catalog.json': encode(market) };
    const keys = ['furnitureSets', 'appearanceSets', 'cookingIndex', 'starseaTravel', 'cultivation', 'consignmentCatalog', 'home', 'cookingCalculator', 'creaturesIndex', 'neighborsIndex', 'shop', 'gardening',
      'furnitureIndex', 'appearanceIndex', 'loomix-shopping', 'achievements', 'actions', 'bazaar-shop',
      'gift-boxes', 'design-cards', 'planet-decorations', 'avatars', 'titles', 'building-blueprints', 'ground-designs'];
    for (const key of keys) {
      const file = manifest.files[key];
      compressed[file] = encode(contents.get(file));
    }
    const text = JSON.stringify({ manifest, compatible, compressed });
    writeFileSync(output, text);
    console.log(`内置 ${keys.length} 份图鉴数据，${Buffer.byteLength(text)} 字节，兼容 ${compatible.join(' / ')}`);
  } });
  return output;
}
