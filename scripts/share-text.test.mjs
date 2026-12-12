import test from 'node:test';
import assert from 'node:assert/strict';
import { shareAllCropsText, shareListingText, sharePersonalText } from '../src/lib/market-share-text.ts';
import { materialsShareText, redeemCodesShareText } from '../src/lib/wiki-share-text.ts';

const profile = { nick: '小满', starCode: 'ABC123', uid: '100000001' };
const other = { nick: '月亮', uid: '100000002' };
const rows = [{ profile: other, price: 24 }, { profile, price: 48 }];
const period = '2026-12-12-0';

test('按点击时刻过滤未开始、恰好过期和已结束的兑换码，保留长期码', () => {
  const at = '2026-12-12T10:00:00+08:00';
  const now = Date.parse(at);
  const expired = [{ code: 'END', endTime: at }, { code: 'OLD', endTime: '2026-12-01' }, { code: 'NEXT', startTime: '2027-01-01' }];
  assert.equal(redeemCodesShareText('国服', expired, now), '');
  assert.equal(redeemCodesShareText('国服', [...expired, { code: 'XBGD1204', reward: '奇物海哨 ×10', startTime: at },
    { code: 'XBGD1204CC', reward: '暖心小礼：碎钱 ×100、石英 ×1、碎石 ×10' }], now), `🎁 星布谷地｜国服兑换码
XBGD1204：奇物海哨 ×10
XBGD1204CC：碎钱 ×100、石英 ×1、碎石 ×10
及时兑换，避免兑换码过期～
星布谷星笺：https://xbgd.pid.im/`);
});

test('公开菜价缺星空码填暂无，按价格排名且不公开 UID', () => {
  assert.equal(shareAllCropsText([{ name: '小麦', ...rows[0] }], period), `🥬 星布谷地｜今日最高菜价
12月12日 上午场（06:00–12:00）
小麦 24碎钱 月亮 星空码 暂无
更多菜价：https://xbgd.pid.im/mutual/#crops`);
  assert.equal(shareListingText('crops', '番茄', rows, period), `🍅 星布谷地｜番茄收购价
12月12日 上午场 12:00刷新
🥇 48碎钱 小满 星空码 ABC123
🥈 24碎钱 月亮 星空码 暂无
更多菜价：https://xbgd.pid.im/mutual/#crops`);
  assert.match(shareListingText('crops', '番茄', rows, '2026-12-12-2'), /夜间场 次日06:00刷新/);
  assert.match(shareListingText('crops', '番茄', rows, '2026-12-12-1'), /下午场 20:00刷新/);
});

test('个人分享使用所选账号，菜价同行，店内外统一逐项列出', () => {
  assert.equal(sharePersonalText('crops', profile, [{name:'小麦',price:23},{name:'番茄',price:48}], period), `🥬 来我家卖菜啦！
小满 ABC123 100000001
12月12日上午场 12:00刷新
小麦 23碎钱 | 番茄 48碎钱
分享我的菜价：https://xbgd.pid.im/mutual/#crops`);
  assert.equal(sharePersonalText('shop', other, [{name:'布艺小方凳',inside:true},{name:'番茄种子',inside:false}]), `🛍️ 我家的格连商店上新啦！
月亮 暂无 100000002
· 布艺小方凳
· 番茄种子
更多在售：https://xbgd.pid.im/mutual/#shop`);
});

test('在售附参考价，物品与生物寄售只附卖家信息', () => {
  assert.equal(shareListingText('shop', '布艺小方凳', rows, undefined, 220), `🛍️ 星布谷地｜格连商店
布艺小方凳 220碎钱
① 月亮 星空码 暂无
② 小满 星空码 ABC123
更多在售：https://xbgd.pid.im/mutual/#shop`);
  for (const name of ['三色锦鲤', '石英']) assert.equal(shareListingText('consignments', name, [{profile, entry:{stars:3,shiny:true}}]), `📦 星布谷地｜${name}寄售
① 小满 星空码 ABC123
库存随时变化，以实际寄售为准。
更多寄售：https://xbgd.pid.im/mutual/#consignments`);
});

test('制作材料列出成品和合计，两组保留空行和不同乘号', () => {
  assert.equal(materialsShareText([{name:'物品名1',qty:1},{name:'物品名2',qty:2}], [{name:'木材',qty:30},{name:'石英',qty:12}]), `📋 星布谷地｜制作材料
制作物品
物品名1 x1
物品名2 x2

材料清单
木材 ×30
石英 ×12`);
});
