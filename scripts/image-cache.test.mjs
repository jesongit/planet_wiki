import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ASSET_BASE } from '../apps/uni/src/config/env.ts';
import { bindImage } from '../apps/uni/src/shared/image-source.ts';
import { initThumbnails } from '../apps/uni/src/shared/thumbnails.ts';
import { performanceSnapshot } from '../apps/uni/src/shared/performance.ts';

const id = n => n.toString(16).padStart(24, '0');
const url = n => `${ASSET_BASE}/assets/wiki/optimized/${id(n)}.webp`;
const name = n => `img-${id(n)}.webp`;
const tick = () => new Promise(resolve => setImmediate(resolve));
const mb = 1024 * 1024;
function setup(t) {
  const downloads = [];
  const files = new Map();
  const storage = new Map();
  const fs = {
    accessSync() {},
    stat({ success }) {
      success({ stats: [...files].map(([file, size]) => ({ path: '/' + file, stats: { size, isFile: () => true } })) });
    },
    statSync() { return { size: 10 * mb }; },
    copyFileSync(temp, dest) { files.set(dest.split('/').pop(), this.statSync(temp).size); },
    unlinkSync(path) {
      assert.ok(path.startsWith('wxfile://usr/wiki-images-v1/'));
      assert.ok(files.delete(path.split('/').pop()));
    },
  };
  globalThis.wx = {
    env: { USER_DATA_PATH: 'wxfile://usr' }, getFileSystemManager: () => fs,
    downloadFile: options => downloads.push(options),
    getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value),
  };
  t.after(() => { delete globalThis.wx; });
  return { downloads, files, storage, fs, async finish(i, statusCode = 200) {
    downloads[i].success({ statusCode, tempFilePath: 'tmp' });
    await tick();
  } };
}

test('仅缓存本站哈希图，不读取或删除用户文件，优先淘汰最久未访问的文件', async t => {
  const { downloads, files, storage, finish } = setup(t);
  files.set('journal.json', 99 * mb);
  for (const i of [1, 2, 3]) files.set(name(i), 10 * mb);
  storage.set('wiki-images-order-v1', ['../../journal.json', name(3), name(1), name(2)]);
  const { requestImage } = await import('../apps/uni/src/shared/image-cache.ts?lru');
  for (const src of [url(1) + '?token=test', 'wxfile://usr/avatar.png', `${ASSET_BASE}/assets/avatar.webp`, url(1).replace(ASSET_BASE, 'https://example.invalid')]) {
    assert.equal(await new Promise(resolve => requestImage(src, resolve)), src);
  }
  assert.ok((await new Promise(resolve => requestImage(url(3), resolve))).endsWith(name(3)));
  const paths = [];
  requestImage(url(4), path => paths.push(path));
  requestImage(url(4), path => paths.push(path));
  await tick();
  assert.deepEqual(downloads.map(d => d.url), [url(4)]);
  await finish(0);
  assert.deepEqual(paths, Array(2).fill('wxfile://usr/wiki-images-v1/' + name(4)));
  assert.deepEqual([...files.keys()], ['journal.json', name(2), name(3), name(4)]);
  const metrics = performanceSnapshot();
  for (const event of ['image.hit', 'image.dedupe', 'image.download', 'image.evict']) assert.ok(metrics.some(e => e.name === event));
  assert.ok(metrics.every(e => Object.values(e.detail).every(n => typeof n === 'number')));
});

test('首屏请求优先于低优先级和预加载，预加载最多占一个并发位', async t => {
  const { downloads, finish } = setup(t);
  const { requestImage, prefetchImages } = await import('../apps/uni/src/shared/image-cache.ts?priority');
  prefetchImages([url(4), url(5), url(4)]);
  requestImage(url(3), () => {}, 'low');
  requestImage(url(2), () => {});
  requestImage(url(1), () => {}, 'high');
  await tick();
  assert.deepEqual(downloads.map(d => d.url), [1, 2, 3, 4].map(url));
  await finish(0);
  assert.equal(downloads.length, 4);
  await finish(3);
  assert.equal(downloads[4].url, url(5));
  for (const i of [1, 2, 4]) await finish(i);
});

test('懒加载等待可见，离屏取消排队，仅小图标选缩略图，解码失败回退原图', async t => {
  const { downloads, files, finish } = setup(t);
  const hash = '1234567890';
  initThumbnails({ hash, thumbnails: { hash, icons: { ['o' + id(7)]: id(8) } } });
  t.after(() => initThumbnails(null));
  let notify;
  const scope = { properties: { ahc: 'catalog-icon data-v-1' }, createIntersectionObserver() {
    return { relativeToViewport() { return this; }, observe(_, fn) { notify = n => fn({ intersectionRatio: n }); }, disconnect() {} };
  } };
  const shown = [];
  const binding = bindImage(scope, { src: url(7), loading: 'lazy' }, src => shown.push(src));
  await tick();
  assert.equal(downloads.length, 0);
  for (let i = 1; i <= 4; i++) bindImage(scope, { src: url(i) }, () => {});
  notify(1);
  await tick();
  notify(0);
  for (let i = 0; i < 4; i++) await finish(i);
  assert.equal(downloads.length, 4);
  notify(0.5);
  await tick();
  assert.equal(downloads[4].url, `${ASSET_BASE}/thumbnails/${id(8)}.webp`);
  await finish(4);
  assert.ok(shown.at(-1).endsWith(`thumb-${id(8)}.webp`));
  assert.equal(binding.handleError(), true);
  assert.equal(files.has(`thumb-${id(8)}.webp`), false);
  assert.equal(shown.at(-1), url(7));
  assert.equal(binding.handleError(), false);
  binding.stop();
  scope.properties.ahc = 'wiki-hero-image';
  const big = bindImage(scope, { src: url(7) }, src => shown.push(src));
  await tick();
  assert.equal(downloads[5].url, url(7));
  big.stop();
  await finish(5);
  assert.equal(shown.at(-1), undefined);
});

test('清单确认之前不缓存 PNG，换版后重新下载两个目录的图标', async t => {
  const { downloads, finish } = setup(t);
  const { requestImage, setImageVersion } = await import('../apps/uni/src/shared/image-cache.ts?versions');
  const load = src => new Promise(resolve => requestImage(src, resolve));
  const a = `${ASSET_BASE}/assets/standalone/58952.png`;
  const b = `${ASSET_BASE}/assets/wiki/client/png/11661_-8705043318832666824_f5258d391954421e.png`;
  assert.equal(await load(a), a);
  setImageVersion('../invalid');
  assert.equal(await load(b), b);
  for (const version of ['0123456789', 'abcdef1234']) {
    setImageVersion(version);
    assert.equal(await load(a + '?user=1'), a + '?user=1');
    for (const src of [a, b]) {
      const i = downloads.length;
      const result = load(src);
      await tick();
      assert.equal(downloads[i].url, `${src}?v=${version}`);
      await finish(i);
      assert.ok((await result).endsWith(`${version}-${src.split('/').pop()}`));
      assert.equal(await load(src), await result);
    }
  }
  assert.equal(downloads.length, 4);
});

test('离开首页停止未开始的预加载，保留可见组件的同图请求', async t => {
  const { downloads, finish } = setup(t);
  const { requestImage, prefetchImages } = await import('../apps/uni/src/shared/image-cache.ts?leave');
  const leave = prefetchImages([url(1), url(2), url(3)]);
  await tick();
  const shared = new Promise(resolve => requestImage(url(2), resolve));
  leave();
  leave();
  await finish(0);
  await finish(1);
  assert.ok((await shared).endsWith(name(2)));
  assert.deepEqual(downloads.map(d => d.url), [url(1), url(2)]);
});

test('文件索引尚未就绪时退出页面也不发起下载', async t => {
  const { fs, downloads } = setup(t);
  let ready;
  fs.stat = ({ success }) => { ready = () => success({ stats: [] }); };
  const { prefetchImages } = await import('../apps/uni/src/shared/image-cache.ts?startup');
  const leave = prefetchImages([url(1), url(2)]);
  await tick();
  leave();
  ready();
  await tick();
  assert.equal(downloads.length, 0);
});

test('下载域名明确被拒后排队、并发和后续缩略图都回退原图，重启恢复下载', async t => {
  const { downloads, files, finish } = setup(t);
  const { requestImage, prefetchImages } = await import('../apps/uni/src/shared/image-cache.ts?denied');
  const thumb = n => `${ASSET_BASE}/thumbnails/${id(n)}.webp`;
  const load = n => new Promise(resolve => requestImage(thumb(n), resolve, 'auto', url(n)));
  const pending = [1, 2, 3, 4, 5].map(load);
  await tick();
  assert.equal(downloads.length, 4);
  downloads[0].fail({ errMsg: 'downloadFile:fail url not in domain list' });
  await tick();
  for (const i of [1, 2, 3]) await finish(i);
  assert.deepEqual(await Promise.all(pending), [1, 2, 3, 4, 5].map(url));
  assert.equal(files.size, 0);
  prefetchImages([url(7)]);
  assert.equal(await load(6), url(6));
  const other = 'https://other.example.com/a.webp';
  assert.equal(await new Promise(resolve => requestImage(other, resolve, 'auto', url(1))), other);
  await tick();
  assert.equal(downloads.length, 4);
  const restarted = await import('../apps/uni/src/shared/image-cache.ts?restarted');
  const retry = new Promise(resolve => restarted.requestImage(url(1), resolve));
  await tick();
  await finish(4);
  assert.ok((await retry).endsWith(name(1)));
});

test('超时、域名解析失败与 HTTP 403 不会停用后续缓存', async t => {
  const { downloads, finish } = setup(t);
  const { requestImage } = await import('../apps/uni/src/shared/image-cache.ts?transient');
  const load = () => new Promise(resolve => requestImage(url(1), resolve));
  for (const errMsg of ['downloadFile:fail timeout', 'downloadFile:fail domain resolution failed']) {
    const pending = load();
    await tick();
    downloads.at(-1).fail({ errMsg });
    assert.equal(await pending, url(1));
  }
  const forbidden = load();
  await tick();
  await finish(2, 403);
  assert.equal(await forbidden, url(1));
  const retry = load();
  await tick();
  await finish(3);
  assert.ok((await retry).endsWith(name(1)));
});

test('缺失微信 API、HTTP 失败与写入超限时保留原地址', async t => {
  const { requestImage } = await import('../apps/uni/src/shared/image-cache.ts?fallback');
  const load = () => new Promise(resolve => requestImage(url(1), resolve, 'auto', url(2)));
  assert.equal(await load(), url(1));
  const { fs, finish } = setup(t);
  const failed = load();
  await tick();
  await finish(0, 404);
  assert.equal(await failed, url(2));
  fs.copyFileSync = () => { throw new Error('quota'); };
  const full = load();
  await tick();
  await finish(1);
  assert.equal(await full, url(2));
  let shown;
  bindImage(undefined, { loading: 'lazy', src: url(1) }, src => { shown = src; });
  assert.equal(shown, url(1));
});
