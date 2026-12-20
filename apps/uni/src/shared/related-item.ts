import type { loadVersionedData, loadChunk } from './data';
import { islandResourceGroups, type IslandResources } from '../../../../src/lib/starsea-travel.ts';
import type { CatalogItem, CatalogDetail } from './catalog';
import type { GardeningData } from './gardening';
import { itemQuality } from '../../../../src/lib/catalog-quality.ts';

const anchors = {
  actions: 'action', 'design-cards': 'design-card', 'bazaar-shop': 'bazaar', achievements: 'achievement',
  'gift-boxes': 'catalog', entertainment: 'catalog', 'planet-decorations': 'catalog', avatars: 'catalog',
  titles: 'catalog', 'building-blueprints': 'catalog', 'ground-designs': 'catalog',
} as const;
type Section = keyof typeof anchors | 'loomix-shopping' | 'furniture' | 'appearance' | 'creatures' | 'neighbors'
  | 'crops' | 'flowers' | 'chains' | 'gathering' | 'shop' | 'world' | 'starseaTravel';
type Target = { section: Section; id?: number; query?: string; anchor?: string };
const positive = /^[1-9]\d{0,14}$/;

// 微信不依赖浏览器的 URL API。只匹配站内具体条目，不接管套装、栏目和工具入口。
function parse(href: string): Target | undefined {
  const match = /^\/([a-z0-9/-]+?)\/?(?:\?([^#]*))?(?:#([^#]+))?$/.exec(href);
  if (!match) return;
  const [, path, search = '', fragment = ''] = match;
  const params = new Map<string, string>();
  let anchor: string;
  try {
    for (const pair of search.split('&')) {
      const at = pair.indexOf('=');
      if (at > 0) params.set(pair.slice(0, at), decodeURIComponent(pair.slice(at + 1).replace(/\+/g, ' ')).trim());
    }
    anchor = decodeURIComponent(fragment);
  } catch { return; }
  if (params.has('tool')) return;
  const query = params.get('q');
  function lookup(section: Section, key?: string): Target | undefined {
    if (key !== undefined) return positive.test(key) ? { section, id: Number(key), anchor } : undefined;
    if (!anchor && query) return { section, query };
  }
  const catalog = /^(furniture|appearance|shop)(?:\/page\/(?:[1-9]\d*|all))?$/.exec(path);
  if (catalog) {
    if (catalog[1] === 'shop') return lookup('shop', /^(?:item-)?(\d+)$/.exec(anchor)?.[1]);
    return lookup(catalog[1] as 'furniture' | 'appearance', /^item-(\d+)$/.exec(anchor)?.[1] ?? params.get('focus'));
  }
  const profile = /^(creatures|neighbors)(?:\/(\d+))?$/.exec(path);
  if (profile) {
    const id = profile[2] ?? params.get('id');
    return id ? lookup(profile[1] as 'creatures' | 'neighbors', id) : undefined;
  }
  if (path === 'gardening/crops') return lookup('crops', /^(?:crop|fruit)-(\d+)$/.exec(anchor)?.[1]);
  if (path === 'gardening/flowers') return lookup('flowers', /^flower-(\d+)$/.exec(anchor)?.[1]);
  if (path === 'gardening/chains') return lookup('chains', /^chain-(\d+)$/.exec(anchor)?.[1]);
  if (path === 'gathering' || path === 'gathering/all') return lookup('gathering', /^gather-(\d+)$/.exec(anchor)?.[1]);
  if ((path === 'world' || path === 'loomix-shopping') && /^tv-\d+-.+-\d+$/.test(anchor)) return { section: 'loomix-shopping', anchor };
  if (path === 'world' && /^(?:activity|chapter)-\d+$/.test(anchor)) return lookup('world', anchor.split('-')[1]);
  if (path === 'guides/islets' && params.has('id')) return lookup('starseaTravel', params.get('id'));
  if (['world', 'starsea-travel', 'starsea-travel/islands'].includes(path) && /^island-\d+$/.test(anchor)) return lookup('starseaTravel', anchor.slice(7));
  if (!Object.prototype.hasOwnProperty.call(anchors, path)) return;
  const section = path as keyof typeof anchors;
  const prefix = anchors[section] + '-';
  if (!anchor.startsWith(prefix)) return;
  const key = anchor.slice(prefix.length);
  if (positive.test(key)) return lookup(section, key);
  if ((section === 'titles' && /^resident-(?:(?:mbti|zodiac)-)?\d+$/.test(key)) ||
      (section === 'ground-designs' && /^(?:ground|print)-\d+$/.test(key))) return { section, anchor };
}

export function isRelatedItem(href: string): boolean { return !!parse(href); }

interface Entry {
  id?: number | string; name?: string; icon?: string; desc?: string; category?: string; tag?: string;
  anchor?: string; anchors?: string[]; source?: string; sources?: { text: string }[]; planting?: string;
  quality?: { tier?: string; label?: string }; price?: number; currency?: string; shelf?: string;
  rewards?: { name: string; qty: number }[]; major?: string; minor?: string; tracker?: { goals?: number[] };
  region?: string; theme?: string; islandType?: string; title?: string; summary?: string; cardImage?: string;
  cat?: string; habitat?: string; season?: string; time?: string; weather?: string; fishPrice?: number;
  npcId?: number; avatar?: string; encounterArea?: string; encounterIsland?: { name: string }; birthday?: { day: number; month: number };
  prefs?: { like?: Entry[]; dislike?: Entry[] };
}
export interface RelatedCard {
  name: string; icon?: string; tier?: string; tags: string[]; details: { label: string; value: string }[]; desc?: string;
}
function card(row: Entry, tags: (string | undefined)[] = [], facts: [string, string | undefined][] = []): RelatedCard {
  const details: RelatedCard['details'] = [];
  for (const [label, value] of facts) if (value) details.push({ label, value });
  return {
    name: row.name || row.title || '', icon: row.icon || row.avatar || row.cardImage, tier: row.quality?.tier,
    tags: [...new Set([...tags, row.category, row.tag, row.quality?.label].filter((s): s is string => !!s))],
    details, desc: row.desc || row.summary,
  };
}
function matches({ id, query }: Target, key?: number | string | null, name?: string) {
  return id != null ? key === id : !!query && (query === name || query === String(key ?? ''));
}
function gardenCard(t: Target, data: GardeningData, hint?: string) {
  if (t.section === 'crops') {
    for (const seed of data.crops) {
      const base = !t.anchor?.startsWith('fruit-') && matches(t, seed.seedId, seed.seedName);
      const fruit = seed.variants.find(v => matches(t, v.fruitId, v.fruitName) || matches(t, v.plantId, v.plantName));
      if (!base && !fruit) continue;
      return card({ name: fruit?.fruitName || fruit?.plantName || seed.seedName, icon: fruit?.icon || seed.icon },
        ['作物', fruit?.form, fruit?.rank], [['种子', fruit && seed.seedName], ['成熟', seed.days ? `${seed.days} 天` : undefined],
          ['来源', seed.source], ['收获', base ? seed.variants.map(v => v.fruitName || v.plantName).join('、') : undefined]]);
    }
  } else if (t.section === 'flowers') {
    const f = data.flowers.find(x => matches(t, x.plantId, x.plantName) || matches(t, x.materialId, x.materialName) || matches(t, x.budId, x.budName));
    if (!f) return;
    const material = matches(t, f.materialId, f.materialName) || hint === f.materialName;
    const bud = matches(t, f.budId, f.budName);
    return card({ name: bud ? f.budName : material ? f.materialName : f.plantName,
      icon: material && f.materialIcon || f.icon || f.materialIcon, quality: f.quality, desc: f.harvestNote },
      [f.species, f.color], [['花株', material || bud ? f.plantName : undefined], ['花材', material ? undefined : f.materialName], ['来源', f.source]]);
  } else if (t.section === 'chains') {
    const seed = data.chains.find(x => matches(t, x.seedId, x.seedName) || x.stages.some(s => matches(t, s.id, s.name)));
    if (seed) return card({ name: seed.seedName, icon: seed.icon }, ['生长链'], [['生长阶段', seed.chain], ['花材', seed.flower]]);
  } else {
    const item = data.gathering.find(x => matches(t, x.id, x.name));
    if (item) return card(item, [], [['来源', item.source]]);
  }
}

// 由组件传入共用加载器，按需读取一个领域。大图鉴只加载命中的分片。
export async function loadRelatedItem(href: string, hint: string | undefined, load: typeof loadVersionedData, chunk: typeof loadChunk): Promise<RelatedCard | undefined> {
  const t = parse(href);
  if (!t) return;
  const { section, anchor } = t;
  if (section === 'furniture' || section === 'appearance') {
    const index = await load<CatalogItem[]>(section === 'furniture' ? 'furnitureIndex' : 'appearanceIndex');
    const item = index.find(x => matches(t, x.id, x.name));
    if (!item) return;
    const details = await chunk<CatalogDetail[]>(section, item.chunk);
    const full = details.find(x => x.id === item.id);
    return card({ ...item, ...full, quality: itemQuality(item.decorQualityRank) },
      [item.catalogCategory, ...item.propertyTags?.map(tag => tag.text) ?? []], [['套装', item.setName],
        ['来源', item.acquire?.join('、') || full?.source || item.source], ['制作', full?.mats?.map(m => `${m.name} ×${m.qty}`).join('、')]]);
  }
  if (section === 'crops' || section === 'flowers' || section === 'chains' || section === 'gathering') {
    return gardenCard(t, await load<GardeningData>('gardening'), hint);
  }
  if (section === 'shop') {
    const { products } = await load<{ products: (Entry & { itemId: number; rowIds?: number[] })[] }>('shop');
    const row = products.find(x => t.id && /^\d+$/.test(anchor || '') ? x.rowIds?.includes(t.id) : matches(t, x.itemId, x.name));
    if (row) return card(row, [row.shelf], [['售价', row.price == null ? undefined : `${row.price} 碎钱`]]);
    return;
  }
  if (section === 'starseaTravel') {
    type Island = Entry & { zone?: string; resources?: IslandResources };
    const data = await load<{ islands: Island[]; seeds?: { islandId: number; name: string; referenceOnly?: boolean }[] }>(section);
    const row = data.islands.find(x => x.id === t.id);
    if (!row) return;
    const resources = islandResourceGroups.map(([key, label]): [string, string | undefined] => [label,
      row.resources?.[key]?.map(x => x.name + (x.quantity && x.quantity > 1 ? ` ×${x.quantity}` : '')).join('、')]);
    const seeds = data.seeds?.filter(x => x.islandId === t.id && x.referenceOnly).map(x => x.name).join('、');
    return card(row, [row.region, row.islandType, row.zone], [...resources, ['参考种子', seeds]]);
  }
  if (section === 'world') {
    const world = await load<{ activities: Entry[]; season: { chapters: Entry[] } }>(section);
    const items = anchor?.startsWith('chapter-') ? world.season.chapters : world.activities;
    const row = items.find(x => x.id === t.id);
    if (row) return card(row);
    return;
  }
  const rows = await load<Entry[]>(section);
  const row = rows.find(x => anchor && (x.anchor === anchor || x.anchors?.includes(anchor)) ||
    t.id != null && (section === 'neighbors' ? x.npcId : x.id) === t.id);
  if (!row) return;
  if (section === 'creatures') return card(row, [row.cat, row.season], [['地区', row.region], ['生境', row.habitat],
    ['时段', row.time], ['天气', row.weather], ['基础售价', row.fishPrice == null ? undefined : `${row.fishPrice} 碎钱`]]);
  if (section === 'neighbors') return card(row, ['友邻'], [
    ['生日', row.birthday && `${row.birthday.month}月${row.birthday.day}日`], ['邂逅区域', row.encounterArea], ['初遇岛屿', row.encounterIsland?.name],
    ['喜欢', row.prefs?.like?.map(x => x.name).join('、')], ['不喜欢', row.prefs?.dislike?.map(x => x.name).join('、')]]);
  return card(row, [row.major, row.minor], [['来源', row.source || row.sources?.map(x => x.text).join('、')], ['种植', row.planting],
    ['售价', row.price == null ? undefined : `${row.price} ${row.currency || ''}`.trim()], ['目标', row.tracker?.goals?.join(' / ')],
    ['奖励', row.rewards?.map(x => x.name + (x.qty > 1 ? ` ×${x.qty}` : '')).join('、')]]);
}
