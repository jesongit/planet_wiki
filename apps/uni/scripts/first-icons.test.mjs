import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { remoteSetCovers } from '../src/shared/first-icon-covers.ts';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { asset, assetPath } from '../src/shared/assets.ts';
import { firstIconFor } from '../src/shared/first-icons.ts';
import { bindImage } from '../src/shared/image-source.ts';
import { fullCalculatorRows } from '../src/shared/cooking-calculator.ts';
import { copyFirstIcons } from './copy-first-icons.mjs';
import paths from '../first-icons/paths.json' with { type: 'json' };

test('部署按清单复制预制图标，逐张核对运行时路径和内容', t => {
  const out = mkdtempSync(join(tmpdir(), 'weixin-first-icons-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const web = join(out, 'web');
  copyFirstIcons(web);
  copyFirstIcons(pathToFileURL(out), 'mp-weixin');
  assert.equal(readdirSync(join(web, 'first-icons')).length, paths.length);
  assert.equal(readdirSync(join(out, 'first-icons')).length, paths.length - remoteSetCovers.size);
  let saved = 0;
  for (const [index, path] of paths.entries()) {
    const name = `${index}${path.endsWith('.png') ? '.png' : ''}.webp`;
    const input = readFileSync(new URL(`../first-icons/public/assets/${name}`, import.meta.url));
    assert.deepEqual(readFileSync(join(web, 'first-icons', name)), input);
    const local = firstIconFor(asset(path));
    if (remoteSetCovers.has(path)) {
      assert.equal(local, undefined);
      assert.equal(existsSync(join(out, 'first-icons', name)), false);
      saved += input.length;
    } else {
      assert.equal(local, `/first-icons/${name}`);
      assert.deepEqual(readFileSync(join(out, local)), input);
    }
  }
  assert.ok(saved >= 150 * 1024, `微信仅节省 ${saved} 字节`);
});

test('首屏图标直接使用包内路径，解码失败仅回退一次，停止后忽略错误', () => {
  for (const [ahc, path] of [['market-price-icon', 'standalone/58952.png'], ['official-star-bullet', 'official/star-brown.png'],
    ['btn-corner-star', 'official/star-cream.png'], ['dish-image', 'standalone/27502.png'], ['ingredient-image', 'standalone/94446.png']]) {
    const src = asset(path);
    const shown = [];
    const binding = bindImage({ properties: { ahc: `${ahc} data-v-demo` } }, { src, loading: 'lazy' }, value => shown.push(value));
    assert.ok(firstIconFor(src));
    assert.deepEqual(shown, [firstIconFor(src)]);
    assert.equal(binding.handleError(), true);
    assert.equal(binding.handleError(), false);
    assert.deepEqual(shown, [firstIconFor(src), src]);
    binding.stop();
    assert.equal(binding.handleError(), true);
    assert.equal(shown.length, 2);
  }
});

test('旧站缺少的娱乐用具在图鉴与搜索中直接使用包内图标', () => {
  const ids = [37450, 72552, 39221, 25967, 22943, 29436, 67531, 13717, 65360, 85855,
    38492, 11075, 17867, 89688, 931];
  for (const id of ids) {
    const src = asset(`standalone/${id}.png`);
    const local = firstIconFor(src);
    assert.ok(local, src);
    assert.ok(existsSync(new URL(`../../../public/assets/standalone/${id}.png`, import.meta.url)));
    for (const ahc of ['catalog-icon', 'search-entry-icon']) {
      const shown = [];
      const binding = bindImage({ properties: { ahc } }, { src, loading: 'lazy' }, value => shown.push(value));
      assert.deepEqual(shown, [local]);
      binding.stop();
    }
  }
});

test('远程懒加载图标提前观察上方 80px 和下方 240px，销毁时取消观察', () => {
  let margins, disconnected = false;
  const scope = { properties: { ahc: 'catalog-icon' }, createIntersectionObserver() {
    return { relativeToViewport(value) { margins = value; return this; }, observe() {}, disconnect() { disconnected = true; } };
  } };
  const binding = bindImage(scope, { src: asset('standalone/999999999.png'), loading: 'lazy' }, () => {});
  assert.deepEqual(margins, { top: 80, bottom: 240 });
  assert.equal(disconnected, false);
  binding.stop();
  assert.equal(disconnected, true);
});

test('同源大图、外部同路径图片和带查询参数的地址不替换', () => {
  const src = asset('standalone/58952.png');
  assert.equal(firstIconFor('https://example.org/assets/standalone/58952.png'), undefined);
  assert.equal(firstIconFor(src + '?v=2'), undefined);
  const shown = [];
  const binding = bindImage({ properties: { ahc: 'wiki-plate' } }, { src, loading: 'lazy' }, value => shown.push(value));
  assert.deepEqual(shown, [undefined, src]);
  assert.equal(binding.handleError(), false);
});

test('家具和服饰套装各前三张离线占位，后续封面进入视口才请求原图', () => {
  const furniture = ['84416d7bf8ee662cb036c0e6', 'c30fa8531c8bd827607dafd4', '22ed2ca98ffc9a4e75a022b3'];
  for (const hash of furniture) assert.ok(firstIconFor(asset(`wiki/optimized/${hash}.webp`)));
  for (const id of [30582, 52639, 13963]) assert.ok(firstIconFor(asset(`standalone/${id}.png`)));
  for (const path of remoteSetCovers) {
    const src = asset(path);
    const seen = [];
    let enter;
    const scope = { properties: { ahc: 'set-cover-img' }, createIntersectionObserver() {
      return { relativeToViewport() { return this; }, observe(_, cb) { enter = cb; }, disconnect() {} };
    } };
    const binding = bindImage(scope, { src, loading: 'lazy' }, value => seen.push(value));
    assert.deepEqual(seen, [undefined]);
    enter({ intersectionRatio: 1 });
    assert.deepEqual(seen, [undefined, src]);
    assert.equal(binding.handleError(), false);
    binding.stop();
  }
});

const h5 = new URL('../../../dist-h5/data/', import.meta.url);
const manifest = new URL('manifest.json', h5);
test('本地 H5 数据首批 12 道菜、默认食材与常用图鉴均命中', { skip: !existsSync(manifest) }, () => {
  const { hash, files } = JSON.parse(readFileSync(manifest, 'utf8'));
  const data = key => JSON.parse(readFileSync(new URL(`v/${hash}/${files[key]}`, h5), 'utf8'));
  const check = path => assert.ok(firstIconFor(asset(path)), path);
  const sets = ['appearanceSets', 'furnitureSets'].map(key => data(key).slice(0, 12));
  assert.deepEqual(remoteSetCovers, new Set(sets.flatMap(rows => rows.slice(3).map(set => assetPath(set.icon || set.iconBig)))));
  for (const set of sets.flatMap(rows => rows.slice(0, 3))) {
    const src = asset(set.icon || set.iconBig);
    const seen = [];
    let enter;
    const scope = { properties: { ahc: 'set-cover-img' }, createIntersectionObserver() {
      return { relativeToViewport() { return this; }, observe(_, cb) { enter = cb; }, disconnect() {} };
    } };
    const binding = bindImage(scope, { src, loading: 'lazy' }, value => seen.push(value));
    const placeholder = firstIconFor(src);
    assert.ok(placeholder);
    assert.deepEqual(seen, [placeholder]);
    enter({ intersectionRatio: 1 });
    assert.deepEqual(seen, [placeholder, src]);
    assert.equal(binding.handleError(), true);
    assert.deepEqual(seen, [placeholder, src, placeholder]);
    assert.equal(binding.handleError(), false);
    binding.stop();
  }
  for (const recipe of fullCalculatorRows(data('cooking'), data('cookingValue')).slice(0, 12)) {
    check(recipe.icon);
    for (const slot of recipe.slots) if (slot.options[0]?.icon) check(slot.options[0].icon);
  }
  for (const rows of [data('creatures'), data('furnitureIndex'), data('appearanceIndex'), data('gardening').gathering, data('shop').products]) {
    for (const row of rows.slice(0, 12)) check(row.icon);
  }
});
