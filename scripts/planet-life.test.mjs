import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { life } from './planet/life.mjs';

function transform(data, base = {}) {
  const official = new Map((data['collection/official.json'] ?? []).map(x => [`${x.category}/${x.entityId}`, x]));
  const domains = new Map();
  function entity(row) {
    if (!row.entity) return row;
    const { domain, id } = row.entity;
    if (!domains.has(domain)) domains.set(domain, new Map(data[`${domain}.json`].map(x => [x.id, x])));
    return { ...domains.get(domain).get(id), ...row };
  }
  return life({ data, base, revision: 123, entity, image: id => id ? `r2/${id}` : '',
    official: (category, id) => official.get(`${category}/${id}`) });
}

test('按当前生物 ID 更新图鉴、鱼价和图片，不复用已删除的条目和旧星级', () => {
  const base = { creatures: [{ id: 9 }, { id: 1, name: '旧', hasUses: true, fishPrice: 90, codexStarScores: { rank: 2, totals: [3] } }] };
  const data = {
    'creatures/species.json': [{ id: 2, name: '新增', category: '昆虫' }, { id: 1, name: '新', category: '河鱼', image: 'a', minCm: 0, maxCm: 2 }],
    'collection/entries.json': [{ id: 1, creatureDisplayNumber: 7, introduction: '介绍' }],
    'collection/official.json': [{ category: 'creatures', entityId: 1, entryId: 1, points: [0, 2, 4] }],
    'economy/item-values.json': [{ itemId: 1, valueField14: 0 }],
  };
  const before = structuredClone({ data, base });
  const { creatures } = transform(data, base);
  assert.deepEqual(creatures.map(x => x.name), ['新', '新增']);
  const [fish, bug] = creatures;
  assert.equal(fish.icon, 'r2/a');
  assert.equal(fish.fishPrice, 0);
  assert.equal(fish.hasUses, true);
  assert.equal(fish.creatureDisplayNumber.number, 7);
  assert.equal(fish.codexSizeRange.minCm, 0);
  assert.equal(fish.codexStarScores.rank, undefined);
  assert.deepEqual(fish.codexStarScores.totals, [0, 2, 4]);
  assert.equal(fish.exhibitionSource, 'codexDescription');
  assert.equal(bug.inHomepageCodex, false);
  assert.deepEqual({ data, base }, before);
});

test('菜谱、成品、条件和槽位分别关联，零价与零体力不被旧数据覆盖', () => {
  const data = {
    'items/materials.json': [{ id: 7, name: '桃', image: 'peach', obtain: '采集' }],
    'cooking/recipes.json': [{ id: 11, name: '桃汁', productId: 22, stamina: 0, tier: 2, tags: ['饮品'],
      ingredients: [{ slot: 3, condition: 'fruit', label: '水果', tier: 'blue', quantity: 2 }, { slot: 1, itemId: 7, label: '桃', quantity: 1 }],
      defaultSlots: [{ slot: 3, itemId: 7 }], exactIngredients: [{ itemId: 7, quantity: 3 }] }],
    'cooking/ingredients.json': [{ condition: 'fruit', itemIds: [7] }],
    'cooking/prices.json': { proficiencyBonuses: [0, 2], ingredients: [{ itemId: 7, price: 0 }] },
    'collection/official.json': [{ category: 'cooking', entityId: 11, entryId: 22, points: 0 }],
    'collection/entries.json': [{ id: 22, entity: { domain: 'cooking/recipes', id: 11 } }],
  };
  const { cooking, cookingValue } = transform(data, { cookingValue: { ingredientPrices: { 7: 9, 8: 9 } } });
  const [recipe] = cooking.recipes;
  assert.equal(recipe.codexFacts.id, 22);
  assert.equal(recipe.inHomepageCodex, true);
  assert.deepEqual(recipe.baseStamina, { points: 0, dataRevision: 123 });
  assert.equal(recipe.exactText, '桃 ×3');
  assert.equal(recipe.ingredients[0].rule, '蓝色 · 水果 ×2');
  assert.equal(recipe.ingredients[0].defaultId, 7);
  assert.equal(recipe.ingredients[1].fixed, true);
  assert.equal(recipe.ingredients[1].options[0].icon, 'r2/peach');
  assert.deepEqual(cookingValue.ingredientBuyback, { 7: 0 });
  assert.deepEqual(cookingValue.ingredientPrices, { 7: 0 });
  assert.deepEqual(cooking.proficiencyBonuses, [0, 2]);
});

test('友邻信件以 npcId 归属，喜好与委托以当期配置为准', () => {
  const { neighbors: [n] } = transform({
    'characters/neighbors.json': [{ id: 4, name: '阿云', preferences: { like: [], dislike: [8] }, requests: [{ id: 3 }],
      requestDetails: [{ id: 2, hint: '错' }, { id: 3, hint: '对' }] }],
    'characters/letters.json': [{ sender: '阿云', id: 5 }, { npcId: 4, id: 6, body: '信' }],
    'items/furniture.json': [{ id: 8, name: '桌子' }],
  }, { neighbors: [{ npcId: 4, prefs: { like: [{ id: 9 }] } }] });
  assert.equal(n.letterCount, 1);
  assert.equal(n.letters[0].id, 6);
  assert.deepEqual(n.prefs.like, []);
  assert.equal(n.prefs.dislike[0].href, '/furniture/#item-8');
  assert.equal(n.decor[0].hint, '对');
});

test('园艺按种子归组，培育路线使用新花卡并排除失效亲本', () => {
  const base = { gardening: { flowerRecipes: [{ species: '百合', recipes: [
    { parentA: 1, parentB: 1, result: 2 }, { parentA: 2, parentB: 3, result: 4 },
  ] }] } };
  const data = {
    'plants/flowers.json': [1, 2, 4].map(id => ({ id, name: '红百合株', image: `img${id}`, materialId: id + 50, qualityRank: 0 })),
    'collection/official.json': [1, 2, 4].map(entityId => ({ category: 'flowers', entityId, entryId: entityId + 50 })),
    'plants/crops.json': [{ id: 6, name: '种子' }], 'plants/variants.json': [{ seedId: 6, id: 9, fruitId: 7 }, { seedId: 8, id: 10 }],
    'plants/cultivation.json': { watering: { visitors: [0] } },
  };
  const { gardening, cultivation } = transform(data, base);
  assert.equal(gardening.crops[0].variantCount, 1);
  assert.deepEqual(gardening.watering.visitors, [0]);
  assert.equal(cultivation[0].routes[0].goal.icon, 'r2/img2');
  assert.equal(cultivation[0].routes[0].steps[0][0], gardening.flowers[0]);
  data['collection/official.json'] = [];
  assert.deepEqual(transform(data, base).cultivation, []);
});

const sample = new URL('../../planet-data/work/site-120.json', import.meta.url);
const manifest = new URL('../dist-h5/data/manifest.json', import.meta.url);
const read = url => JSON.parse(readFileSync(url, 'utf8'));
test('本地 1.2.0 完整样本与版本化网站基线', { skip: !existsSync(sample) || !existsSync(manifest) }, () => {
  const data = read(sample);
  const { files, basePath } = read(manifest);
  const keys = ['creatures', 'cooking', 'cookingValue', 'neighbors', 'gardening', 'cultivation'];
  const base = Object.fromEntries(keys.map(k => [k, read(new URL(`../dist-h5${basePath}/${files[k]}`, import.meta.url))]));
  const out = transform(data, base);
  assert.deepEqual(Object.keys(out), keys);
  const g = out.gardening;
  assert.deepEqual([out.creatures.length, out.cooking.recipes.length, out.neighbors.length, g.crops.length,
    g.crops.flatMap(x => x.variants).length, g.flowers.length, g.gathering.length, g.chains.length], [322, 166, 18, 17, 153, 95, 245, 64]);
  assert.deepEqual([out.creatures.filter(x => x.inHomepageCodex).length, out.cooking.recipes.filter(x => x.inHomepageCodex).length,
    g.flowers.filter(x => x.flowerInHomepageCodex).length, g.gathering.filter(x => x.inCodex).length], [317, 157, 93, 40]);
  assert.equal(out.creatures.filter(x => x.fishPrice != null).length, 139);
  // NPCs 14, 78012 and 78010 have letters but are absent from the neighbor list.
  assert.equal(out.neighbors.flatMap(x => x.letters).length, 145);
  assert.equal(out.cultivation.length, 14);
  const hybridIds = g.flowers.filter(f => f.hybridTag && f.flowerInHomepageCodex).map(f => f.plantId);
  assert.deepEqual(g.flowerRecipes.flatMap(group => group.recipes.map(r => r.result)).sort(), hybridIds.sort());
  assert.deepEqual(out.cooking.recipes.map(x => x.summary), base.cooking.recipes.map(x => x.summary));
  const slots = recipes => recipes.flatMap(x => x.ingredients.map(y => [x.id, y.slot, y.rule, y.defaultId, y.unverified, y.options.map(z => z.itemId)]));
  assert.deepEqual(slots(out.cooking.recipes), slots(base.cooking.recipes));
  assert.deepEqual(out.cultivation.map(x => x.routes.map(y => y.goal.plantId)), base.cultivation.map(x => x.routes.map(y => y.goal.plantId)));
});

test('图鉴同时提供食材收购价和实际成本，专售食材缺少报价时保留未知成本', () => {
  const { cookingValue } = transform({
    'items/materials.json': [1, 2, 3].map(id => ({ id, obtain: id === 3 ? '采集' : '格连商店购买' })),
    'cooking/prices.json': { ingredients: [1, 2, 3].map(itemId => ({ itemId, price: 2 })) },
    'economy/shops.json': { offers: [1, 1, 2, 3].map((itemId, id) => ({ itemId, id })) },
    'economy/shop-details.json': { offers: [10, 12, 0, 15].map((rawField10, id) => ({ rawField10, id })) },
  });
  assert.deepEqual(cookingValue.ingredientBuyback, { 1: 2, 2: 2, 3: 2 });
  assert.deepEqual(cookingValue.ingredientPrices, { 1: 10, 3: 2 });
});
