import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isRelatedItem, loadRelatedItem } from '../src/shared/related-item.ts';

const resolve = (href, data, hint, chunk = () => assert.fail('不应读分片')) =>
  loadRelatedItem(href, hint, async key => { assert.ok(key in data, key); return data[key]; }, chunk);

test('关联卡片仅匹配具体条目，排除栏目、菜谱、套装、工具、外链与非法编码', async () => {
  for (const url of ['/', '/cooking/#recipe-2110100', '/cooking/#food-30000', '/furniture/sets/2/', '/appearance/sets/2/#item-1',
    '/furniture/page/1/', '/furniture/?q=%20', '/furniture/?focus=0', '/furniture/?q=%ZZ', '/creatures/?season=current',
    '/gardening/flowers/?tool=hair', '/gathering/?tool=uses', '/shop/', '/neighbors/', '/world/#season', '/titles/#unknown',
    '/starsea-travel/', '/guides/islets/', '//shop/?q=2', 'https://example.com/furniture/#item-12']) {
    assert.equal(isRelatedItem(url), false, url);
    assert.equal(await resolve(url, {}), undefined);
  }
});

test('分页锚点、focus、中文名称和数字查询只取命中分片，详情保留来源、材料和品质', async () => {
  for (const kind of ['furniture', 'appearance']) {
    const data = { [kind + 'Index']: [{ id: 8, name: '星光', chunk: 0 }, { id: 42, name: '星光灯', chunk: 2, decorQualityRank: 2, acquire: ['制作'] }] };
    for (const suffix of ['page/2/#item-42', '?focus=42', '?q=42', '?q=' + encodeURIComponent('星光灯')]) {
      const card = await resolve(`/${kind}/${suffix}`, data, undefined, async (key, index) => {
        assert.deepEqual([key, index], [kind, 2]);
        return [{ id: 42, name: '星光灯', mats: [{ name: '木材', qty: 2 }] }];
      });
      assert.equal(card.name, '星光灯');
      assert.equal(card.tier, 'purple');
      assert.deepEqual(card.details.map(x => x.value), ['制作', '木材 ×2']);
    }
    assert.equal(await resolve(`/${kind}/?q=星`, data), undefined);
  }
});

test('作物、果实、花材、采集物、生长链按条目编号或完整名称解析', async () => {
  const data = { gardening: {
    crops: [{ seedId: 1, seedName: '小麦种子', variants: [{ fruitId: 2, fruitName: '小麦' }] }],
    flowers: [{ plantId: 3, plantName: '白百合株', materialId: 4, materialName: '白百合' }],
    gathering: [{ id: 5, name: '杂草' }], chains: [{ seedId: 6, seedName: '树种', chain: '树种 → 树苗' }],
  } };
  for (const [url, name] of [['gardening/crops/#crop-1', '小麦种子'], ['gardening/crops/#fruit-2', '小麦'],
    ['gardening/crops/?q=小麦', '小麦'], ['gardening/flowers/#flower-3', '白百合株'], ['gardening/flowers/?q=4', '白百合'],
    ['gathering/all/#gather-5', '杂草'], ['gathering/?q=杂草', '杂草'], ['gardening/chains/#chain-6', '树种']]) {
    assert.equal((await resolve('/' + url, data)).name, name);
  }
  assert.equal((await resolve('/gardening/flowers/#flower-3', data, '白百合')).name, '白百合');
});

test('生物和友邻兼容新旧详情地址，补充图鉴、活动和商店按各自的业务键查询', async () => {
  const data = {
    creatures: [{ id: 22, name: '青鳉' }], neighbors: [{ npcId: 23, name: '哈佩诺', encounterIsland: { name: '邂逅岛' } }],
    shop: { products: [{ itemId: 14, name: '路面', rowIds: [308] }] }, world: { activities: [{ id: 13, name: '活动' }] },
    'loomix-shopping': [{ name: '帽子', anchors: ['tv-3-电视-上新-2'] }], 'bazaar-shop': [{ name: '街市商品', anchor: 'bazaar-89' }],
    'design-cards': [{ name: '创想卡', anchor: 'design-card-7' }], titles: [{ name: '称号', anchor: 'catalog-resident-mbti-1011' }],
    'ground-designs': [{ name: '格纹', anchor: 'catalog-print-1' }], actions: [{ name: '牵手', anchor: 'action-1' }],
  };
  for (const [url, name] of [['creatures/22/', '青鳉'], ['creatures/?id=22', '青鳉'], ['neighbors/23/', '哈佩诺'], ['neighbors/?id=23', '哈佩诺'],
    ['shop/#308', '路面'], ['world/#activity-13', '活动'], ['loomix-shopping/#' + encodeURIComponent('tv-3-电视-上新-2'), '帽子'],
    ['bazaar-shop/#bazaar-89', '街市商品'], ['design-cards/#design-card-7', '创想卡'], ['titles/#catalog-resident-mbti-1011', '称号'],
    ['ground-designs/#catalog-print-1', '格纹'], ['actions/#action-1', '牵手']]) assert.equal((await resolve('/' + url, data)).name, name);
});

test('岛屿列表、地图和旧地址加载同一份资源，标明数量与参考来源', async () => {
  const data = { starseaTravel: { islands: [{ id: 3, name: '小湖屿', resources: {
    creatures: [{ name: '青鳉' }], abundanceChest: [{ name: '碎钱', quantity: 200 }],
  } }], seeds: [{ name: '树种', islandId: 3, referenceOnly: true }] } };
  for (const href of ['/starsea-travel/islands/#island-3', '/starsea-travel/#island-3', '/guides/islets/?id=3', '/world/#island-3']) {
    const result = await resolve(href, data);
    assert.deepEqual(result.details.map(x => x.value), ['青鳉', '碎钱 ×200', '树种']);
  }
});

test('内容卡片不含二级导航、弹窗或页面分包依赖', () => {
  const source = readFileSync(new URL('../src/components/RelatedItemCard.vue', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /WikiLink|<a\s|:href=|<navigator|navigateTo|Dialog|\/pages\//);
});
