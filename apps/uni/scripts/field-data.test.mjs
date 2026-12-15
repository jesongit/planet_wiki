import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ingredientChoices } from '../src/shared/cooking-calculator.ts';

const load = key => JSON.parse(readFileSync(new URL(`../../../public/data/${key}.json`, import.meta.url), 'utf8'));
const topics = 'season uses luca recorder economy voyage homes hair cooking islets friends souvenirs codes'.split(' ');
const field = Object.fromEntries(topics.map(key => [key, load(`field/${key}`)]));
const indexed = (rows, key = 'id') => {
  const map = new Map(rows.map(row => [row[key], row]));
  assert.equal(map.size, rows.length, `${key} 必须唯一`);
  return map;
};
const sum = (rows, key) => rows.reduce((n, row) => n + (row[key] ?? 0), 0);
const scope = new Set(load('codex').filter(row => !row.homepageExclusion).map(row => row.id));
const coins = indexed(field.economy.currencies);

test('攻略数据在同一客户端修订上生成，公开公告单独标注来源及截止时区', () => {
  for (const [slug, data] of Object.entries(field)) {
    if (slug !== 'codes') assert.equal(data.dataRevision ?? data.revision, 1807739, slug);
    assert.doesNotMatch(JSON.stringify(data), /\{\{|\$\{|media_archive\/|data_src\/|\uFFFD/);
  }
  const { region, timeNote, steps, offers } = field.codes;
  assert.match(region, /以游戏内为准/);
  assert.match(timeNote, /北京时间/);
  assert.deepEqual(steps, ['设置', '账号', '兑换码']);
  assert.ok(offers.length);
  for (const offer of offers) {
    assert.ok(/^[a-z0-9]{6,40}$/i.test(offer.code));
    assert.ok(offer.reward && offer.title && Number.isFinite(Date.parse(offer.expiresAt)));
    assert.match(offer.expiresAt, /\+08:00$/);
    for (const link of [offer.source, offer.deadlineSource]) assert.equal(new URL(link).protocol, 'https:');
  }
});

test('生态季边界连续，离开名单等于本季减下季，活动星屿独立标记', () => {
  const { calendar, creatures, leaving } = field.season;
  const ids = indexed(creatures);
  assert.deepEqual(new Set(ids.keys()), new Set(load('creatures').filter(x => scope.has(x.id)).map(x => x.id)));
  assert.equal(ids.size, 317);
  assert.equal(creatures.filter(x => x.s1).length, 48);
  assert.equal(calendar[0].start, '2026-12-04T06:00:00+08:00');
  calendar.forEach(({ start, endExclusive }, i) => {
    assert.ok(Date.parse(start) < Date.parse(endExclusive));
    assert.match(start, /T06:00:00\+08:00$/);
    if (i) assert.equal(calendar[i - 1].endExclusive, start);
  });
  const seasons = ['春季', '夏季', '秋季', '冬季'];
  const members = seasons.map(s => new Set(creatures.filter(x => x.season === '全年' || x.season.includes(s)).map(x => x.id)));
  assert.deepEqual(members.map(x => x.size), [282, 257, 210, 266]);
  for (const [i, season] of seasons.entries()) {
    const expected = [...members[i]].filter(id => !members[(i + 1) % 4].has(id));
    assert.deepEqual(leaving[season].toSorted(), expected.toSorted());
  }
  assert.equal([...members[3]].filter(id => !ids.get(id).s1).length, 219);
});

test('按固定食材和候选组重建全部配方槽，公开可选范围与烹饪计算器一致', () => {
  const { items, recipes } = field.uses;
  const candidates = load('recipe-ingredients');
  const expected = new Map(), actual = new Map(), allowed = new Set();
  for (const { id, productId, conds } of load('cooking')) {
    for (const cond of conds) {
      const options = cond.itemId ? [{ itemId: cond.itemId }] : candidates[cond.cond] ?? [];
      for (const { itemId } of options) {
        const recipe = recipes[id];
        assert.equal(recipe.productId, productId);
        assert.equal(recipe.href, `/cooking/#recipe-${id}`);
        const key = `${itemId}/${id}/${cond.slot}`;
        expected.set(key, [cond.qty, Boolean(cond.itemId)]);
      }
      for (const { itemId } of ingredientChoices({ options, qty: cond.qty })) allowed.add(`${itemId}/${id}`);
    }
  }
  const shown = new Set();
  for (const [id, item] of Object.entries(items)) {
    for (const [recipe, slots] of Object.entries(item.recipes)) {
      if (!['48004', '48005'].includes(id)) shown.add(`${id}/${recipe}`);
      assert.equal(slots.length, new Set(slots).size);
      for (const slot of slots) {
        const { qty, fixed } = recipes[recipe].slots[slot];
        actual.set(`${id}/${recipe}/${slot}`, [qty, fixed]);
      }
    }
  }
  assert.deepEqual(actual, expected);
  assert.deepEqual(shown, allowed);
  assert.equal(shown.size, 9066);
  assert.equal(Object.keys(items[41001].recipes).length, 19);
  assert.deepEqual(items[41001].recipes[2110027], [1, 2]);
});

test('材料反查包含图鉴外成品，碎木 99 件均能按家具 ID 定位', () => {
  const { items, furniture } = field.uses;
  const expected = new Map(), actual = new Map();
  for (const { id, name, mats, craftable } of load('furniture').items) {
    if (!craftable) continue;
    assert.equal(furniture[id].name, name);
    assert.equal(furniture[id].href, `/furniture/#item-${id}`);
    for (const mat of mats) expected.set(`${mat.id}/${id}`, mat.qty);
  }
  for (const [id, item] of Object.entries(items)) {
    for (const [product, qty] of Object.entries(item.furniture)) actual.set(`${id}/${product}`, qty);
  }
  assert.deepEqual(actual, expected);
  assert.equal(actual.size, 603);
  assert.equal(Object.keys(items[30104].furniture).length, 99);
});

test('露卡树按星系分支，记录员首级不伪造阈值或奖励', () => {
  assert.equal(field.luca.levels.length, 40);
  assert.equal(sum(field.luca.levels, 'buds'), 800);
  field.luca.levels.forEach(({ level, unlocks }, i) => {
    assert.equal(level, i + 1);
    assert.deepEqual(unlocks.map(x => x.galaxy).sort(), [4, 14, 20].includes(level) ? ['禾夏', '塔法'].sort() : ['通用']);
  });
  const { levels, categories, seasons } = field.recorder;
  assert.equal(levels.length, 16);
  assert.equal(levels[0].threshold, null);
  assert.deepEqual(levels[0].rewards, []);
  assert.equal(levels.at(-1).threshold, 48000);
  for (const rows of [levels.slice(1), ...[...categories, ...seasons].map(x => x.milestones)]) {
    rows.forEach(({ threshold, rewards }, i) => {
      assert.ok(threshold > (rows[i - 1]?.threshold ?? 0));
      assert.ok(rewards.length && rewards.every(r => r.name && r.quantity > 0));
    });
  }
});

test('鱼价、衣橱币种和套装成本按真实成员计算，图鉴外成员不默认缺失', () => {
  assert.equal(coins.size, 22);
  const { fishPrices, wardrobe } = field.economy;
  assert.deepEqual(new Set(Object.keys(fishPrices).map(Number)), new Set(load('creatures').filter(r => ['河鱼', '海鱼'].includes(r.cat)).map(r => r.id)));
  assert.equal(fishPrices[41001], 35);
  assert.ok(coins.has(wardrobe.currencyId));
  assert.equal(indexed(wardrobe.items, 'itemId').size, 181);
  assert.equal(field.voyage.pools.length, 11);
  for (const pool of field.voyage.pools) {
    assert.equal(pool.currencyName, coins.get(pool.currencyId).name);
    const members = pool.offers.filter(x => x.memberId);
    indexed(members, 'memberId');
    assert.equal(pool.poolCost, sum(pool.offers, 'price'));
    assert.equal(pool.setCost, sum(members, 'price'));
    for (const x of members) assert.equal(x.tracked, scope.has(x.memberId));
  }
  const set = field.voyage.pools.find(p => p.setId === 433);
  assert.equal(sum(set.offers.filter(x => x.memberId && ![60598, 60594].includes(x.memberId)), 'price'), 880);
});

test('房屋升级费用逐级累加，花签和烹饪菜谱外键有效', () => {
  const { levels, totalCost } = field.homes;
  assert.deepEqual(levels.map(l => l.requiredScore), [null, null, 350, 600, 1000]);
  assert.equal(levels[0].cost, null);
  levels.forEach((l, i) => assert.equal(l.cumulativeCost, sum(levels.slice(0, i + 1), 'cost')));
  assert.equal(totalCost, 106200);
  assert.equal(sum(levels, 'cost'), totalCost);
  for (const m of field.hair.modes) assert.equal(coins.get(m.exchangeId).name, m.exchangeName);
  const flowerIds = new Set(load('gardening').flowers.map(f => f.materialId));
  for (const f of [...field.hair.flowers, ...field.hair.exchangeFlowers]) assert.ok(flowerIds.has(f.id));
  assert.deepEqual(field.cooking.stages.map(x => x.bonusPercent), [0, 10, 15, 20]);
  const recipes = indexed(load('cooking'));
  const products = new Set([...recipes.values()].map(x => x.productId));
  for (const r of field.cooking.recipes) assert.equal(recipes.get(r.id).productId, r.productId);
  for (const c of field.cooking.categories) if (c.miracleProductId != null) assert.ok(products.has(c.miracleProductId));
});

test('星屿原始权重保留特殊分档，信件归属及纪念礼费用和缺省值完整', () => {
  const islands = indexed(load('starsea-travel'));
  const rows = indexed(field.islets.islands);
  assert.deepEqual(new Set(rows.keys()), new Set(islands.keys()));
  assert.deepEqual(rows.get(33).weights, [100, 35, 10]);
  assert.deepEqual(rows.get(124).weights, [55, 35, 8, 2]);
  const npcs = indexed(load('neighbors'), 'npcId');
  for (const npc of field.friends.residents) assert.equal(npc.name, npcs.get(npc.npcId).name);
  assert.equal(indexed(field.friends.residents.flatMap(r => r.letters)).size, 144);
  assert.equal(field.friends.residents.find(x => x.npcId === 1005).gifts.length, 4);
  const { routes, currency, bell } = field.souvenirs;
  for (const c of [currency, bell]) assert.equal(coins.get(c.id).name, c.name);
  for (const route of routes) {
    assert.equal(npcs.get(route.npcId).name, route.name);
    assert.equal(route.levels.length, 12);
    route.levels.forEach((x, i) => assert.equal(x.cumulativeCost, sum(route.levels.slice(0, i + 1), 'cost')));
    assert.equal(sum(route.levels, 'cost'), 114);
  }
  const unknown = routes.flatMap(r => r.levels.flatMap(x => x.rewards)).filter(x => x.qty === null);
  assert.deepEqual(unknown.map(x => x.itemId), Array(5).fill(200010));
});
