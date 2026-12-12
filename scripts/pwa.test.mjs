import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const read = path => readFileSync(new URL(`../dist-h5${path}`, import.meta.url));
const source = read('/sw.js').toString();
const origin = 'https://wiki.test';
function worker(fetch, storage, version) {
  const events = {};
  const self = { location: { origin }, addEventListener: (key, handler) => { events[key] = handler; } };
  const caches = { match: async () => new Response('old shell'), open: async () => caches };
  const script = version ? source.replace(/^const VERSION = '[^']+'/, `const VERSION = '${version}'`) : source;
  const config = runInNewContext(script + '\nCONFIG', { self, URL, Response, caches: storage ?? caches, fetch });
  self.clients = { claim: async () => {} };
  function lifecycle(name) {
    let result;
    events[name]({ waitUntil: pending => { result = pending; } });
    return result;
  }
  function request(path, options = {}) {
    let result;
    events.fetch({ request: { url: new URL(path, origin).href, method: 'GET', headers: new Headers(), ...options },
      respondWith: promise => { result = promise; } });
    return result;
  }
  return { config, request, lifecycle };
}

test('PWA 版本匹配最终缩略图清单、首页和所有代码分片', () => {
  const { config } = worker();
  for (const [path, hash] of Object.entries(config.hashes)) {
    assert.equal(createHash('sha256').update(read(path === '/' ? '/index.html' : path)).digest('hex'), hash, path);
  }
  const manifest = JSON.parse(read('/data/manifest.json'));
  assert.ok(manifest.thumbnails);
  assert.ok(config.data.every(path => path.startsWith(`${manifest.basePath}/`)));
  assert.ok(!config.data.includes(`${manifest.basePath}/${manifest.files.consignmentCatalog}`));
  for (const icon of JSON.parse(read('/app.webmanifest')).icons) {
    const png = read(icon.src);
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.sizes);
  }
});

test('不拦截授权、查询资源、跨域、写操作和市场接口', () => {
  const { request } = worker();
  for (const path of ['/api/market/crops', '/data/market/catalog.json', '/assets/a.png?token=x', 'https://other.test/assets/a.png']) {
    assert.equal(request(path), undefined);
  }
  assert.equal(request('/data/manifest.json', { method: 'POST' }), undefined);
  assert.equal(request('/assets/a.png', { headers: new Headers({ authorization: 'secret' }) }), undefined);
});

test('更新等待期间按原地址使用同版入口，离线市场和未收录页面明确失败', async () => {
  const navigation = { mode: 'navigate' };
  const online = worker(() => new Response('<meta name="wiki-release" content="future">', { headers: { 'Content-Type': 'text/html' } }));
  for (const path of ['/creatures/?now=1', '/mutual/', '/?import=secret']) {
    assert.equal(await (await online.request(path, navigation)).text(), 'old shell');
  }
  const missing = worker(() => new Response('missing', { status: 404 }));
  assert.equal((await missing.request('/missing/', navigation)).status, 404);
  const offline = worker(() => { throw Error('offline'); });
  assert.equal((await offline.request('/creatures/?now=1', navigation)).status, 200);
  for (const path of ['/missing/', '/mutual/']) assert.equal((await offline.request(path, navigation)).status, 503);
});

test('升级失败或等待版被替换，不会误删仍在编辑的旧页分片', async () => {
  const entries = new Map();
  const storage = {
    keys: async () => [...entries.keys()],
    delete: async key => entries.delete(key),
    open: async key => {
      if (!entries.has(key)) entries.set(key, new Map());
      return { put: async (path, response) => entries.get(key).set(path, response) };
    },
    match: async (request, { cacheName }) => entries.get(cacheName)?.get(request.url ?? request)?.clone(),
  };
  const fail = () => new Response(null, { status: 503 });
  const chunk = '/assets/old.js';
  await (await storage.open('starnote-A')).put(origin + chunk, new Response('old module'));
  await worker(fail, storage, 'A').lifecycle('activate');
  await assert.rejects(worker(fail, storage, 'B').lifecycle('install'), /Unavailable core/);
  assert.equal(entries.has('starnote-B'), false);
  await storage.open('starnote-waiting');
  await storage.open('unrelated-app');
  await storage.open('starnote-C');
  const latest = worker(fail, storage, 'C');
  await latest.lifecycle('activate');
  assert.equal(entries.has('starnote-waiting'), false);
  assert.equal(entries.has('unrelated-app'), true);
  assert.equal(await (await latest.request(chunk)).text(), 'old module');
});
