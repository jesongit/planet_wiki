// 仅本地离线运行。部署只调用 copy-first-icons.mjs，不依赖 dist-h5、sharp 或媒体归档。
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assetPath } from '../src/shared/assets.ts';
import { fullCalculatorRows } from '../src/shared/cooking-calculator.ts';
import { comparePlantSuites } from '../src/shared/gardening.ts';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const h5 = join(root, 'dist-h5');
const archive = join(root, 'media_archive/local-workspace');
const pack = join(root, 'apps/uni/first-icons');
const sharp = createRequire(import.meta.resolve('astro'))('sharp');
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const { hash, files } = json(join(h5, 'data/manifest.json'));
if (!/^[a-f0-9]{10}$/.test(hash)) throw new Error('无效图鉴版本');
const data = key => json(join(h5, 'data/v', hash, files[key]));
const recipes = fullCalculatorRows(data('cooking'), data('cookingValue'));
const garden = data('gardening');
const crops = garden.crops.flatMap(crop => crop.variants).sort((a, b) =>
  Number(b.inHomepageCodex) - Number(a.inHomepageCodex) ||
  (a.inHomepageCodex ? comparePlantSuites(a.suiteId, b.suiteId) : 0) || a.fruitId - b.fruitId);
const catalog = key => data(key).sort((a, b) => (a.catalogRank ?? Infinity) - (b.catalogRank ?? Infinity)
  || Number(b.inHomepageCodex) - Number(a.inHomepageCodex) || a.id - b.id);
const lists = [data('creatures'), catalog('furnitureIndex'), catalog('appearanceIndex'),
  garden.gathering, crops, data('shop').products.filter(product => product.offers.length)];
const icons = new Map();
function add(path, edge = 92) {
  if (!path) return;
  const url = assetPath(path);
  icons.set(url, Math.max(edge, icons.get(url) ?? 0));
}
add('standalone/58952.png', 64);
add('official/star-brown.png', 48);
add('official/star-cream.png', 48);
// 无手账筛选时的默认顺序。先保证各页一批，剩余预算按批次顺序补充。
for (let i = 0; i < 24; i++) {
  const recipe = recipes[i];
  add(recipe.icon);
  for (const slot of recipe.slots) add(slot.options[0]?.icon, 80);
  for (const list of lists) add(list[i]?.icon);
}
// Both cards use the same viewport. Reserve the full first batch for each set list.
for (const key of ['furnitureSets', 'appearanceSets']) {
  for (const entry of data(key).slice(0, 12)) add(entry.icon || entry.iconBig, 216);
}
// 旧站没有这批娱乐用具图。固定追加在常规批次之后，使用已核验的发布 PNG。
const entertainment = new Set([
  37450, 72552, 39221, 25967, 22943, 29436, 67531, 13717, 65360, 85855,
  38492, 11075, 17867, 89688, 931,
].map(id => assetPath(`standalone/${id}.png`)));
const source = join(archive, 'public/assets/first-icons', hash);
const published = join(pack, 'public/assets');
mkdirSync(source, { recursive: true });
mkdirSync(published, { recursive: true });
const paths = [];
const names = [];
let total = 0;
let regular = 0;
const batch = [...icons].filter(([, edge]) => edge >= 216 || regular++ < 127);
const selected = new Set(batch.map(([url]) => url));
for (const url of entertainment) if (!selected.has(url)) batch.push([url, 64]);
for (const [url, edge] of batch) {
  const bytes = readFileSync(join(entertainment.has(url) ? join(root, 'public') : h5, url));
  const original = join(source, `original-${paths.length}.${url.split('.').pop()}`);
  writeFileSync(original, bytes);
  const webp = await sharp(original).resize(edge, edge, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 78, alphaQuality: 100, effort: 5 }).toBuffer();
  if (total + webp.length > 575 * 1024) throw new Error('首批图标超过预算');
  total += webp.length;
  const name = `${paths.length}${url.endsWith('.png') ? '.png' : ''}.webp`;
  writeFileSync(join(source, name), webp);
  paths.push(url);
  names.push(name);
}
execFileSync(process.execPath, [join(archive, 'scripts/pages-images.mjs'), '--source-dir', source,
  '--output-dir', published, '--write', ...names], { stdio: 'inherit' });
writeFileSync(join(pack, 'paths.json'), JSON.stringify(paths, null, 2) + '\n');
console.log(`${hash} · ${paths.length} 张 · ${(total / 1024).toFixed(1)} KiB`);
