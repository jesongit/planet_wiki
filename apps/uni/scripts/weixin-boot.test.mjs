import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';

// Load the real CommonJS output in the same order as WeChat. Bundling alone
// does not catch cycles in the vendor chunk and application configuration.
test('微信小程序编译产物可启动并注册全部页面，首次进入图鉴不等待网络', { timeout: 5000 }, async () => {
  const requests = [];
  let reply;
  const root = resolve('dist-mp-weixin');
  const pages = JSON.parse(readFileSync(resolve(root, 'app.json'), 'utf8')).pages;
  const modules = new Map();
  let app;
  let registered = 0;
  const register = options => {
    const page = pages[registered++];
    const methods = options.methods ?? options;
    assert.equal(typeof methods.onShareAppMessage, 'function', page);
    const redirect = ['pages/web/index', 'pages/errors/not-found'].includes(page);
    assert.equal(typeof methods.onShareTimeline, redirect ? 'undefined' : 'function', page);
  };
  const context = createContext({
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    wx: {
      request: ({url, success}) => {
        requests.push(url);
        if (url.endsWith('/manifest.json')) reply = data => success({ statusCode: 200, data });
        else success({ statusCode: 200, data: [{ id: 42 }] });
        return { abort() {} };
      },
      base64ToArrayBuffer: value => Uint8Array.from(Buffer.from(value, 'base64')).buffer,
      getLaunchOptionsSync: () => ({}), getAppBaseInfo: () => ({}), getSystemInfoSync: () => ({ platform: 'ios', language: 'zh_CN' }),
      getStorageSync: () => '', setStorageSync() {}, getWindowInfo: () => ({}), getDeviceInfo: () => ({platform: 'ios'}), canIUse: () => false,
    },
    getApp: () => app, getCurrentPages: () => [], App: options => { app = options; }, Component: register, Page: register,
  });
  context.global = context;
  function load(filename) {
    assert.ok(filename.startsWith(root + sep));
    if (!modules.has(filename)) {
      const module = { exports: {} };
      modules.set(filename, module);
      const init = runInContext(`(function(require, module, exports){${readFileSync(filename, 'utf8')}\n})`, context, { filename });
      init(id => load(resolve(dirname(filename), id)), module, module.exports);
    }
    return modules.get(filename).exports;
  }
  load(resolve(root, 'app.js'));
  app.onLaunch({});
  assert.ok(Array.isArray(app.globalData.wikiPerformance()));
  for (const page of pages) load(resolve(root, page + '.js'));
  assert.equal(registered, pages.length);
  const data = load(resolve(root, 'shared/data.js'));
  const prices = await data.loadVersionedData('cookingValue');
  assert.ok(Object.keys(prices.ingredientBuyback).length && Object.keys(prices.ingredientPrices).length);
  assert.equal(prices.proficiencyBonuses.length, 4);
  assert.ok((await data.loadListData('creatures')).length);
  assert.ok((await data.loadVersionedData('home')).season.chapters.length);
  assert.ok((await data.loadVersionedData('shop')).products.length);
  assert.deepEqual(requests.map(url => new URL(url).pathname), ['/data/manifest.json']);
  assert.equal(app.globalData.wikiPerformance().filter(event => event.name === 'data:bundled').length, 4);
  const sets = await data.loadVersionedData('furnitureSets');
  const index = new Set((await data.loadVersionedData('furnitureIndex')).map(item => item.id));
  assert.ok(sets.length && sets.every(set => set.members.every(member => index.has(member.id))));
  const clothes = await data.loadVersionedData('appearanceSets');
  const garments = new Set((await data.loadVersionedData('appearanceIndex')).map(item => item.id));
  assert.ok(clothes.length && clothes.every(set => set.members.every(member => garments.has(member.id))));
  const recipes = await data.loadVersionedData('cooking');
  assert.ok(recipes.recipes.some(recipe => recipe.ingredients.some(slot => slot.options.length > 1)));
  assert.ok((await data.loadVersionedData('starseaTravel')).islands.length);
  assert.ok((await data.loadVersionedData('cultivation')).length);
  const market = await data.loadMarketCatalog();
  assert.ok(market.shop.items.length && market.crops.crops.length);
  assert.ok((await data.loadVersionedData('consignmentCatalog')).items.length);
  assert.equal(requests.length, 1, '静态目录不应等待网络');
  assert.doesNotMatch(readFileSync(resolve(root, 'pages/shop/index.wxml'), 'utf8'), /售卖条件/);
  const starter = JSON.parse(readFileSync('apps/uni/dist/starter/starter.json', 'utf8'));
  const hash = starter.compatible[0];
  const { creaturesIndex, neighborsIndex, cookingCalculator, cookingIndex, ...files } = starter.manifest.files;
  reply({ schemaVersion: 1, hash, basePath: `/data/v/${hash}`, dataVersion: starter.manifest.dataVersion, files });
  const details = await data.loadVersionedData('creatures');
  assert.equal(details[0].id, 42);
  assert.equal(new URL(requests[1]).pathname, `/data/v/${hash}/${files.creatures}`);
  assert.equal(await data.loadVersionedData('cookingValue'), prices);
});
