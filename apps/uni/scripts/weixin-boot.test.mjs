import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';
import { inflateRawSync } from 'node:zlib';
import { fieldGuides } from '../../../src/lib/field-guides.ts';

const mainGuides = ['field/cooking.json', 'field/hair.json', 'field/homes.json', 'field/recorder.json', 'field/season.json', 'field/uses.json'];
const friendFile = 'field/friends.json';

test('微信只把公开来信压入友邻分包，主包与专题分包均不重复收录', async () => {
  const { splitFieldStarter } = await import('./starter-data.mjs');
  const files = Object.fromEntries(fieldGuides.map(({ key, slug }) => [key, `field/${slug}.json`]));
  // 换季清单专题已下线，但季节数据仍随主包内置，供图鉴奖励使用。
  files.fieldSeason = 'field/season.json';
  const contents = new Map(Object.values(files).map(name => [name, readFileSync(`public/data/${name}`)]));
  const { main, field, neighbors } = splitFieldStarter({ files }, contents);
  assert.deepEqual(Object.keys(main).sort(), mainGuides);
  assert.equal(Object.keys(field).length, 6);
  assert.deepEqual(Object.keys(neighbors), [friendFile]);
  assert.deepEqual([...Object.keys(main), ...Object.keys(field), ...Object.keys(neighbors)].sort(), Object.values(files).sort());
  for (const [name, body] of Object.entries({ ...main, ...field, ...neighbors })) {
    assert.deepEqual(inflateRawSync(Buffer.from(body, 'base64')), contents.get(name));
  }
  const friends = JSON.parse(contents.get(friendFile));
  assert.deepEqual(Object.keys(friends).sort(), ['dataRevision', 'notes', 'residents']);
  assert.ok(friends.residents.length);
  for (const resident of friends.residents) {
    assert.deepEqual(Object.keys(resident).sort(), resident.gifts
      ? ['giftSource', 'gifts', 'letters', 'name', 'npcId'] : ['letters', 'name', 'npcId']);
    for (const gift of resident.gifts ?? []) assert.deepEqual(Object.keys(gift).sort(), ['id', 'name']);
    for (const letter of resident.letters) assert.deepEqual(Object.keys(letter).sort(), ['body', 'id', 'title']);
  }
  assert.throws(() => splitFieldStarter({ files: { ...files, duplicate: friendFile } }, contents), /重复内置专题/);
});

const expectedPackages = {
  about: ['index'],
  field: ['index', 'season', 'uses', 'cooking', 'luca', 'recorder', 'homes', 'friends', 'souvenirs', 'islets', 'economy', 'hair', 'voyage', 'codes'],
  gardening: ['index', 'crops', 'chains', 'flowers', 'crossbreeding', 'cultivation'],
  guides: ['appraisal', 'decoration'],
  creatures: ['index'],
  'starsea-travel': ['index', 'islands'],
  world: ['index'],
  neighbors: ['index'],
  cooking: ['index'],
  mutual: ['index', 'crops', 'shop'],
  shop: ['index'],
};

function checkPackages(main, packages) {
  assert.equal(main[0], 'pages/index/index');
  assert.equal(main.length, 16);
  assert.equal(packages.length, Object.keys(expectedPackages).length);
  for (const [dir, expected] of Object.entries(expectedPackages)) {
    const pkg = packages.find(pkg => pkg.root === `pages/${dir}`);
    assert.ok(pkg && !pkg.independent, dir);
    assert.deepEqual(pkg.pages.toSorted(), expected.toSorted());
  }
  const pages = [...main, ...packages.flatMap(({ root, pages }) => pages.map(path => `${root}/${path}`))];
  assert.equal(pages.length, 49);
  assert.equal(new Set(pages).size, pages.length);
  return pages;
}

test('普通分包原位注册，业务模块只依赖本包与共享代码', async () => {
  const { default: ts } = await import('typescript');
  const root = resolve('apps/uni/src/pages');
  const source = JSON.parse(readFileSync(`${root}.json`, 'utf8'));
  const paths = pages => pages.map(page => page.path);
  checkPackages(paths(source.pages), source.subPackages.map(pkg => ({ ...pkg, pages: paths(pkg.pages) })));
  const field = source.subPackages.find(pkg => pkg.root === 'pages/field');
  assert.equal(field.pages.find(page => page.path === 'recorder').style.navigationBarTitleText, '记录员登记奖励');
  for (const dir of Object.keys(expectedPackages)) {
    const base = resolve(root, dir);
    for (const file of readdirSync(base, { recursive: true }).filter(name => /\.(?:vue|ts|js)$/.test(name))) {
      const name = resolve(base, file);
      const text = readFileSync(name, 'utf8');
      const script = file.endsWith('.vue') ? [...text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n') : text;
      const tree = ts.createSourceFile(name, script, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
      function inspect(node) {
        let spec;
        if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) {
          const clause = node.importClause;
          const bindings = clause?.namedBindings;
          if (!clause?.name && bindings && ts.isNamedImports(bindings) && bindings.elements.length && bindings.elements.every(el => el.isTypeOnly)) return;
          spec = node.moduleSpecifier;
        } else if (ts.isExportDeclaration(node) && !node.isTypeOnly) spec = node.moduleSpecifier;
        else if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || ts.isIdentifier(node.expression) && node.expression.text === 'require')) spec = node.arguments[0];
        if (spec && ts.isStringLiteralLike(spec)) {
          const target = spec.text.startsWith('@/') ? resolve(root, '..', spec.text.slice(2)) : resolve(dirname(name), spec.text);
          assert.ok(!target.startsWith(root + sep) || target.startsWith(base + sep), `${name} → ${spec.text}`);
        }
        ts.forEachChild(node, inspect);
      }
      inspect(tree);
    }
  }
});

// Load the real CommonJS output in the same order as WeChat. Bundling alone
// does not catch cycles in the vendor chunk and application configuration.
test('微信小程序编译产物可启动并注册全部页面，首次进入图鉴不等待网络', { timeout: 5000 }, async () => {
  const requests = [];
  let reply;
  const root = resolve('dist-mp-weixin');
  const config = JSON.parse(readFileSync(resolve(root, 'app.json'), 'utf8'));
  const packages = config.subPackages ?? config.subpackages ?? [];
  const pages = checkPackages(config.pages, packages);
  const owner = filename => packages.find(pkg => filename.startsWith(resolve(root, pkg.root) + sep))?.root;
  function checkDependency(from, to) {
    assert.ok(to.startsWith(root + sep) && (!owner(to) || owner(to) === owner(from)), `${from} → ${to}`);
  }
  for (const name of readdirSync(root, { recursive: true }).filter(name => name.endsWith('.json'))) {
    const from = resolve(root, name);
    const { usingComponents } = JSON.parse(readFileSync(from, 'utf8'));
    for (const reference of Object.values(usingComponents ?? {})) {
      const to = reference.startsWith('/') ? resolve(root, reference.slice(1)) : resolve(dirname(from), reference);
      checkDependency(from, to);
      assert.ok(existsSync(to + '.json'), `${name} → ${reference}`);
    }
  }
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
  let liveManifest;
  const context = createContext({
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    wx: {
      onNetworkStatusChange() {},
      request: ({url, success}) => {
        requests.push(url);
        if (url.endsWith('/manifest.json')) {
          // 冷启动超时先用内置列表，首次打开详情时可再次请求清单。
          if (liveManifest) success({ statusCode: 200, data: liveManifest });
          else reply = data => { liveManifest = data; success({ statusCode: 200, data }); };
        }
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
      init(id => {
        const target = resolve(dirname(filename), id);
        checkDependency(filename, target);
        return load(target);
      }, module, module.exports);
    }
    return modules.get(filename).exports;
  }
  load(resolve(root, 'app.js'));
  app.onLaunch({});
  assert.ok(Array.isArray(app.globalData.wikiPerformance()));
  for (const page of config.pages) load(resolve(root, page + '.js'));
  assert.equal(registered, config.pages.length);
  const data = load(resolve(root, 'shared/data.js'));
  assert.ok((await data.loadListData('creatures')).length);
  assert.ok((await data.loadVersionedData('home')).season.chapters.length);
  assert.deepEqual(requests.map(url => new URL(url).pathname), ['/data/manifest.json']);
  assert.equal(app.globalData.wikiPerformance().filter(event => event.name === 'data:bundled').length, 2);
  const sets = await data.loadVersionedData('furnitureSets');
  const index = new Set((await data.loadVersionedData('furnitureIndex')).map(item => item.id));
  assert.ok(sets.length && sets.every(set => set.members.every(member => index.has(member.id))));
  const clothes = await data.loadVersionedData('appearanceSets');
  const garments = new Set((await data.loadVersionedData('appearanceIndex')).map(item => item.id));
  assert.ok(clothes.length && clothes.every(set => set.members.every(member => garments.has(member.id))));
  assert.ok((await data.loadVersionedData('starseaTravel')).islands.length);
  const market = await data.loadMarketCatalog();
  assert.ok(market.shop.items.length && market.crops.crops.length);
  assert.ok((await data.loadVersionedData('consignmentCatalog')).items.length);
  const entertainment = await data.loadVersionedData('entertainment');
  assert.equal(entertainment.length, 44);
  const rows = JSON.parse(readFileSync('public/data/entertainment.json', 'utf8'));
  assert.deepEqual(JSON.parse(JSON.stringify(entertainment)), rows.map(row => ({ ...row, anchor: `catalog-${row.id}` })));
  assert.equal(requests.length, 1, '静态目录不应等待网络');
  assert.doesNotMatch(readFileSync(resolve(root, 'pages/shop/index.wxml'), 'utf8'), /售卖条件/);
  const starter = JSON.parse(readFileSync('apps/uni/dist/starter/starter.json', 'utf8'));
  const field = JSON.parse(readFileSync('apps/uni/dist/starter/field.json', 'utf8'));
  const guides = Object.entries(starter.manifest.files).filter(([key]) => key.startsWith('field'));
  const main = Object.keys(starter.compressed).filter(name => name.startsWith('field/'));
  const neighbors = JSON.parse(readFileSync('apps/uni/dist/starter/neighbors.json', 'utf8'));
  assert.deepEqual(main.sort(), mainGuides);
  assert.equal(Object.keys(field).length, 6);
  assert.deepEqual(Object.keys(neighbors), [friendFile]);
  const names = [...main, ...Object.keys(field), ...Object.keys(neighbors)];
  assert.equal(new Set(names).size, 13);
  assert.deepEqual(names.sort(), guides.map(([, name]) => name).sort());
  async function checkGuides(inMain) {
    for (const [key, name] of guides) {
      if (main.includes(name) !== inMain) continue;
      const value = await data.loadVersionedData(key);
      assert.deepEqual(JSON.parse(JSON.stringify(value)), JSON.parse(readFileSync(`public/data/${name}`, 'utf8')));
    }
  }
  await checkGuides(true);
  assert.equal(requests.length, 1, '主包六份专题应在分包加载前可用');
  for (const page of pages.slice(config.pages.length)) load(resolve(root, page + '.js'));
  assert.equal(registered, pages.length);
  const prices = await data.loadVersionedData('cookingValue');
  assert.ok(Object.keys(prices.ingredientBuyback).length && Object.keys(prices.ingredientPrices).length);
  assert.equal(prices.proficiencyBonuses.length, 4);
  const recipes = await data.loadVersionedData('cooking');
  assert.ok(recipes.recipes.some(recipe => recipe.ingredients.some(slot => slot.options.length > 1)));
  assert.ok((await data.loadVersionedData('cultivation')).length);
  assert.ok((await data.loadVersionedData('shop')).products.length);
  // 页面可直接从分享进入，内置数据必须由所属分包独立提供，且不能复制到公共模块。
  const scripts = readdirSync(root, { recursive: true }).filter(name => name.endsWith('.js'))
    .map(name => [owner(resolve(root, name)), readFileSync(resolve(root, name), 'utf8')]);
  for (const dir of ['neighbors', 'gifts', 'gardening', 'shop', 'cooking']) {
    const files = JSON.parse(readFileSync(`apps/uni/dist/starter/${dir}.json`, 'utf8'));
    for (const [name, body] of Object.entries(files)) {
      assert.ok(!starter.compressed[name], name);
      const owners = scripts.flatMap(([pkg, code]) => code.split(body).slice(1).map(() => pkg));
      assert.deepEqual(owners, [dir === 'gifts' ? 'pages/neighbors' : `pages/${dir}`], name);
    }
  }
  context.Component = () => {};
  for (const page of ['index', 'detail']) {
    const config = JSON.parse(readFileSync(resolve(root, `pages/neighbors/${page}.json`), 'utf8'));
    for (const path of Object.values(config.usingComponents ?? {})) {
      const target = path.startsWith('/') ? resolve(root, path.slice(1)) : resolve(root, 'pages/neighbors', path);
      if (owner(target) === 'pages/neighbors') load(target + '.js');
    }
  }
  await checkGuides(false);
  assert.equal(requests.length, 1, '专题在分包内应能直接读取');
  const hash = starter.compatible[0];
  const { creaturesIndex, neighborsIndex, cookingCalculator, cookingIndex, ...files } = starter.manifest.files;
  reply({ schemaVersion: 1, hash, basePath: `/data/v/${hash}`, dataVersion: starter.manifest.dataVersion, files });
  const details = await data.loadVersionedData('creatures');
  assert.equal(details[0].id, 42);
  assert.equal(new URL(requests.at(-1)).pathname, `/data/v/${hash}/${files.creatures}`);
  assert.equal(await data.loadVersionedData('cookingValue'), prices);
  const results = await data.loadVersionedData('searchIndex');
  assert.equal(results[0].id, 42);
  assert.equal(results.length, 46);
  const items = results.filter(row => row.kind === 'entertainment');
  assert.deepEqual(Array.from(items, row => row.id), rows.map(row => row.id));
  assert.equal(results.filter(row => row.kind === 'page' && row.href === '/entertainment/').length, 1);
  for (const row of items) {
    assert.ok(row.py && row.icon);
    assert.equal(row.href, `/entertainment/#catalog-${row.id}`);
    assert.equal(row.uniPath, `/pages/catalog/supplemental?view=entertainment#catalog-${row.id}`);
  }
  assert.equal(items.find(row => row.id === 90053).aliases, '优美波比');
});
