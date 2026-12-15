import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { findSection, matching, fishRows } from '../src/pages/field/lib/economy.ts';
import { beijing, remaining, canCopy } from '../src/pages/field/lib/codes.ts';
const data = path => JSON.parse(readFileSync(new URL(`../../../public/data/${path}.json`, import.meta.url), 'utf8'));
const economy = data('field/economy');
const guide = data('field/codes');

test('生物详情直接展示鱼价，只有旧投影缺价的鱼需要跳转', () => {
  const detail = readFileSync(new URL('../src/pages/creatures/detail.vue', import.meta.url), 'utf8');
  assert.match(detail, /v-if="animal\.fishPrice != null"[^>]*>基础售价 {{ animal\.fishPrice }} 碎钱<\/text>\s*<WikiLink v-else-if="animal\.cat === '海鱼' \|\| animal\.cat === '河鱼'"[^>]+\/guides\/economy\/\?id=/);
  assert.doesNotMatch(detail, /fieldEconomy|from ['"][^'"]+\/field\//);
  const fish = data('creatures').filter(a => ['河鱼', '海鱼'].includes(a.cat));
  assert.deepEqual(fish.map(a => a.id).sort(), Object.keys(economy.fishPrices).map(Number).sort());
});

test('三类 ID 可定位，非法查询及非数值对象属性不能误入鱼价', () => {
  assert.equal(economy.currencies.length, 22);
  assert.equal(economy.wardrobe.items.length, 181);
  for (const c of economy.currencies) assert.equal(findSection(economy, String(c.id)), 'currency');
  for (const item of economy.wardrobe.items) assert.equal(findSection(economy, String(item.itemId)), 'wardrobe');
  for (const id of Object.keys(economy.fishPrices)) assert.equal(findSection(economy, id), 'fish');
  for (const q of ['0', 'toString', '41001x', '1e4', '', ' 41001']) assert.equal(findSection(economy, q), undefined);
  assert.equal(matching(economy.currencies, '服饰币')[0].id, 200014);
  assert.equal(matching(economy.currencies, ' #200014 ')[0].name, '友邻服饰币');
});

test('139 个鱼价按物品 ID 关联，鱼名索引缺失时保留查价能力', () => {
  const rows = fishRows(economy, data('creatures'));
  assert.equal(rows.length, 139);
  assert.ok(rows.every(row => row.name && row.name !== '鱼名待补充'));
  assert.deepEqual(matching(rows, '三色锦鲤'), [{ id: 41001, name: '三色锦鲤', price: 35 }]);
  assert.deepEqual(matching(rows, '41001'), matching(rows, '三色锦鲤'));
  assert.equal(matching(rows, '4100').length, 0);
  assert.equal(matching(fishRows(economy, []), '41001')[0].price, 35);
});

test('跨时区截止时刻按北京时间显示，最后一秒和恢复前台后按绝对时间判定', () => {
  const offer = guide.offers[0];
  const end = Date.UTC(2027, 0, 3, 2);
  assert.equal(beijing(offer.expiresAt), '2027-01-03 10:00:00');
  assert.equal(beijing(new Date(end).toISOString()), beijing(offer.expiresAt));
  assert.equal(remaining(offer.expiresAt, end - 90061000), '剩余 1 天 01:01:01');
  for (const diff of [1000, 500, 1]) {
    assert.equal(remaining(offer.expiresAt, end - diff), '剩余 00:00:01');
    assert.equal(canCopy(offer, end - diff), true);
  }
  for (const diff of [0, 1, 1000, 86400000]) {
    assert.equal(canCopy(offer, end + diff), false);
    assert.equal(remaining(offer.expiresAt, end + diff), '已到期');
  }
  assert.equal(canCopy({ ...offer, code: ' ' }, end - 10), false);
  assert.equal(canCopy({ ...offer, expiresAt: 'invalid' }, end - 10), false);
});
