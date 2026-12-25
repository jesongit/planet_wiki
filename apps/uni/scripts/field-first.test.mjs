import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'vue/compiler-sfc';
import { findItems, linkedUses } from '../src/pages/field/lib/uses.ts';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const load = name => JSON.parse(read(`../../../public/data/field/${name}.json`));
const uses = load('uses');

test('按物品去重菜谱并保留各槽和正确锚点，固定食材和可选食材可区分', () => {
  assert.deepEqual(findItems(uses, '三色锦鲤'), findItems(uses, ' #41001 '));
  const koi = linkedUses(uses, '41001');
  assert.equal(koi.recipes.length, 19);
  assert.equal(koi.slotCount, 21);
  const soup = koi.recipes.find(row => row.key === '2110027');
  assert.equal(soup.href, '/cooking/#recipe-2110027');
  assert.deepEqual(soup.slots.map(slot => [slot.number, slot.fixed, slot.qty]), [[1, false, 1], [2, false, 1]]);
  const wood = linkedUses(uses, '30104');
  assert.equal(wood.furniture.length, 99);
  assert.equal(wood.outside, 11);
  assert.equal(wood.furniture.find(row => row.href === '/furniture/#item-1411').qty, 10);
  assert.equal(linkedUses(uses, '30032').status, '未核实');
});

test('搜索与深链一致排除两种食材，所有有效关系可达，失效关系不可跳转', () => {
  for (const id of ['48004', '48005', 'toString', '__proto__', '1e5', '']) assert.equal(linkedUses(uses, id), undefined);
});

test('动物入口和旧 now 链接仍筛未标记生物，换季清单不再出现在生物图鉴', () => {
  const page = read('../src/pages/creatures/index.vue');
  assert.match(page, /旧链接仅筛选未标记/);
  assert.match(page, /query\.now === '1'/);
  assert.doesNotMatch(page, /catalog-season|fieldSeason|换季清单|season-calendar/);
  assert.match(page, /creatureLevel/);
  assert.doesNotMatch(page + read('../src/shared/home.ts'), /gameClock\(/);
  const detail = read('../src/pages/creatures/detail.vue');
  assert.ok(detail.includes('/guides/economy/?id=${animal.id}'));
  assert.match(detail, /v-if="animal\.hasAppraisal"[^>]*\/guides\/appraisal\/\?item=\$\{animal\.id\}/);
  assert.match(detail, /<ItemUsesButton :id="animal.id" @open="useId = \$event"/);
  assert.match(detail, /<ItemUsesDialog v-if="useId" :id="useId" @close="useId = 0"/);
});

test('交易工具保留唯一标题和图鉴入口，旧来信链接只转跳，原页不依赖专题分包', () => {
  const template = parse(read('../src/pages/field/economy.vue')).descriptor.template.content;
  assert.equal(template.match(/class="fg-title"/g)?.length, 1);
  const header = template.split('</view>')[0];
  assert.match(header, /class="fg-pills"/);
  for (const path of ['shop', 'creatures']) assert.ok(header.includes(`href="/${path}/"`));
  const legacy = read('../src/pages/field/friends.vue');
  assert.match(legacy, /window\.location\.replace/);
  assert.match(legacy, /uni\.redirectTo/);
  assert.match(legacy, /<WikiLink [^>]*:href="destination\.web"/);
  assert.doesNotMatch(legacy, /fg-title|fieldFriends|loadVersionedData/);
  for (const section of ['creatures', 'neighbors']) for (const page of ['index', 'detail']) {
    const body = read(`../src/pages/${section}/${page}.vue`);
    assert.doesNotMatch(body, /from ['"][^'"]*\/field\//);
    if (section !== 'creatures' || page !== 'index') assert.doesNotMatch(body, /loadVersionedData[^\n]+['"]field[A-Z]/);
  }
});
