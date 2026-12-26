import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const read = path => readFileSync(new URL(`../dist-h5${path}`, import.meta.url));
const source = read('/sw.js').toString();
const origin = 'https://wiki.test';
function worker(fetch, storage, version, workerSource = source) {
  const events = {};
  const self = { location: { origin }, addEventListener: (key, handler) => { events[key] = handler; } };
  const caches = { match: async path => path === '/data/manifest.json' ? Response.json(JSON.parse(read(path))) : new Response('old shell'), open: async () => caches };
  const script = version ? workerSource.replace(/^const VERSION = '[^']+'/, `const VERSION = '${version}'`) : workerSource;
  const { config, filesOf } = runInNewContext(script + '\n({config: CONFIG, filesOf})', { self, URL, Response, AbortSignal, crypto, TextDecoder, caches: storage ?? caches, fetch });
  self.clients = { claim: async () => {} };
  function lifecycle(name, data) {
    let result;
    events[name]({ data, waitUntil: pending => { result = pending; } });
    return result;
  }
  function request(path, options = {}) {
    let result;
    const writes = [];
    events.fetch({ request: { url: new URL(path, origin).href, method: 'GET', headers: new Headers(), ...options },
      waitUntil: pending => writes.push(pending),
      respondWith: promise => { result = promise.then(async response => {
        await Promise.all(writes);
        return response;
      }); } });
    return result;
  }
  return { config, request, lifecycle, self, filesOf };
}

function dependencies(config, route, m = JSON.parse(read('/data/manifest.json'))) {
  return Array.from(config.dependencies[config.routes[route.replace(/\/\d+\/$/, '/:id/')]], key => {
    if (key.startsWith('/')) return key;
    assert.equal(typeof m.files[key], 'string', `清单缺少 ${key}`);
    return `${m.basePath}/${m.files[key]}`;
  });
}

test('PWA 版本匹配最终缩略图清单、首页和所有代码分片', () => {
  const { config, filesOf } = worker();
  for (const [path, hash] of Object.entries({ ...config.hashes, ...config.lazy })) {
    assert.equal(createHash('sha256').update(read(path === '/' ? '/index.html' : path)).digest('hex'), hash, path);
  }
  const manifest = JSON.parse(read('/data/manifest.json'));
  assert.ok(manifest.thumbnails);
  const paths = filesOf(manifest).map(file => file.path);
  assert.equal(paths.length, Object.keys(manifest.fileHashes).length - 1);
  assert.ok(paths.every(path => path.startsWith(`${manifest.basePath}/`)));
  assert.ok(!paths.includes(`${manifest.basePath}/${manifest.files.consignmentCatalog}`));
  const guides = paths.filter(path => path.startsWith(`${manifest.basePath}/field/`));
  assert.equal(guides.length, 13);
  for (const path of guides) {
    const href = `/guides/${path.split('/').pop().slice(0, -5)}/`;
    assert.ok(!config.hashes[path]);
    // 换季清单已下线：数据仍随包分发，但不再有对应页面路由。
    if (href === '/guides/season/') {
      assert.equal(config.routes[href], undefined, href);
      continue;
    }
    const redirect = ['/guides/uses/', '/guides/friends/'].includes(href);
    assert.deepEqual(dependencies(config, href).filter(url => url.includes('/field/')), redirect ? [] : [path], href);
    assert.ok(!dependencies(config, '/guides/').includes(path));
  }
  const icons = JSON.parse(read('/app.webmanifest')).icons;
  assert.deepEqual(icons.map(icon => icon.sizes), ['192x192', '512x512']);
  const apple = read('/index.html').toString().match(/rel="apple-touch-icon" href="([^"]+)"/)?.[1];
  for (const icon of [...icons, { src: apple, sizes: '180x180' }]) {
    assert.equal(icon.src, `/assets/pwa/site-logo-${icon.sizes.split('x')[0]}.png`);
    assert.ok(config.hashes[icon.src], `缺少安装图标预缓存 ${icon.src}`);
    const png = read(icon.src);
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.sizes);
  }
});

test('不拦截授权、查询资源、跨域、写操作和市场接口', () => {
  const { request } = worker();
  for (const path of ['/api/market/crops', '/data/market/catalog.json', '/assets/a.png?token=x', 'https://other.test/assets/a.png']) {
    assert.equal(request(path), undefined);
  }
  for (const query of ['expired=aaaaaaaaaa', 'cookingSplitPrices=1']) {
    assert.equal(request(`/data/manifest.json?${query}`), undefined);
  }
  assert.equal(request('/data/manifest.json', { method: 'POST' }), undefined);
  assert.equal(request('/assets/a.png', { headers: new Headers({ authorization: 'secret' }) }), undefined);
});

test('联网优先新入口，失效地址回首页，离线市场和未收录页面明确失败', async () => {
  const navigation = { mode: 'navigate' };
  const online = worker(() => new Response('<meta name="wiki-release" content="future">', { headers: { 'Content-Type': 'text/html' } }));
  for (const path of ['/creatures/?now=1', '/mutual/', '/?import=secret']) {
    assert.match(await (await online.request(path, navigation)).text(), /future/);
  }
  const missing = worker(() => new Response('missing', { status: 404 }));
  const redirect = await missing.request('/missing/', navigation);
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get('location'), origin + '/');
  assert.equal(await (await missing.request('/', navigation)).text(), 'old shell');
  const offline = worker(() => { throw Error('offline'); });
  assert.equal((await offline.request('/creatures/?now=1', navigation)).status, 200);
  for (const path of ['/missing/', '/mutual/']) assert.equal((await offline.request(path, navigation)).status, 503);
});

test('同版标记、跨段标记和超过读取上限的无标记文档均不等待尾段', { timeout: 3000 }, async () => {
  const { release } = worker().config;
  const tag = `<meta name="wiki-release" content="${release}">`;
  for (const chunks of [[tag], [tag.slice(0, 17), tag.slice(17)], ['x'.repeat(8192)]]) {
    let stream;
    const response = new Response(new ReadableStream({ start(controller) { stream = controller; } }),
      { headers: { 'Content-Type': 'text/html' } });
    const online = worker(() => response);
    const pending = online.request('/creatures/?now=1', { mode: 'navigate' });
    for (const chunk of chunks) stream.enqueue(new TextEncoder().encode(chunk));
    assert.equal(await pending, response);
    stream.enqueue(new TextEncoder().encode('尾段'));
    stream.close();
    assert.equal(await response.text(), chunks.join('') + '尾段');
  }
});

test('只预缓存首页，访问或首次直达图鉴后才能离线重开，缺分片时提示离线', async () => {
  const saved = new Map(), requests = [];
  const pathOf = url => new URL(url, origin).pathname;
  const storage = {
    open: async () => storage,
    put: async (url, response) => saved.set(pathOf(url), response),
    match: async url => saved.get(pathOf(url))?.clone(),
  };
  let offline = false, corrupt;
  const { config, request, lifecycle, self } = worker(url => {
    if (offline) throw Error('offline');
    const path = pathOf(url);
    requests.push(path);
    if (path === corrupt) return new Response('wrong version');
    return new Response(read(path === '/' ? '/index.html' : path), {
      headers: { 'Content-Type': path.endsWith('.json') ? 'application/json' : 'text/javascript' },
    });
  }, storage);
  let updates = 0;
  self.skipWaiting = async () => { updates++; };
  await lifecycle('install');
  const pages = requests.filter(path => path.includes('/pages-'));
  assert.equal(pages.length, 1);
  assert.match(pages[0], /pages-index-index\./);
  assert.ok(!requests.some(path => /furniture|appearance|MarketBoard|pages-mutual/.test(path)));
  assert.ok(!Object.keys(config.lazy).some(path => /MarketBoard|pages-mutual/.test(path)));
  const navigate = path => request(path, { mode: 'navigate' });
  for (const route of ['/furniture/', '/appearance/']) {
    const files = dependencies(config, route);
    const page = files.find(path => path.includes('/pages-'));
    assert.ok(page);
    offline = true;
    assert.equal((await navigate(route)).status, 503);
    offline = false;
    if (route === '/furniture/') {
      for (const path of files) await request(path);
    } else {
      await lifecycle('message', { warm: files.map(path => origin + path) });
    }
    offline = true;
    assert.equal((await navigate(route + '?q=test')).status, 200);
    for (const path of files) assert.equal((await request(path)).status, 200);
    saved.delete(page);
    offline = false;
    corrupt = page;
    await request(page);
    assert.equal(saved.has(page), false);
    offline = true;
    assert.equal((await navigate(route)).status, 503);
  }
  // 旧分享只加载跳转壳。首次查看目标图鉴及其工具后，断网仍能重放完整访问链。
  for (const [key, from, target] of [
    ['uses', '/guides/uses/?id=30104', '/gathering/?tool=uses&id=30104'],
    ['friends', '/guides/friends/?id=1005&q=背包满了', '/neighbors/?id=1005&q=背包满了#letters'],
  ]) {
    offline = false;
    const tool = `${JSON.parse(read('/data/manifest.json')).basePath}/field/${key}.json`;
    assert.ok(tool && !saved.has(tool), key);
    for (const href of [from, target]) {
      const files = dependencies(config, pathOf(href));
      assert.ok(files.some(file => file.includes('/pages-')), href);
      assert.ok(!files.includes(tool), href);
      for (const file of files) await request(file);
    }
    await request(tool);
    offline = true;
    for (const href of [from, target]) assert.equal((await navigate(href)).status, 200, href);
    assert.equal((await request(tool)).status, 200, tool);
  }
  assert.equal(updates, 1);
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
  const broken = worker(fail, storage, 'B');
  let activated = false;
  broken.self.skipWaiting = async () => { activated = true; };
  await assert.rejects(broken.lifecycle('install'), /Unavailable core/);
  assert.equal(activated, false);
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

test('运行时分片校验失败保留旧快照，成功后离线可读并拒绝回退或同序号冲突', async () => {
  const saved = new Map();
  const storage = {
    open: async () => storage, match: async key => saved.get(key)?.clone(),
    put: async (key, response) => saved.set(key, response), keys: async () => [...saved.keys()].map(path=>({url:new URL(path,origin).href})),
    delete: async key => saved.delete(key),
  };
  const path = '/data/manifest.json';
  const old = JSON.parse(read(path));
  saved.set(path, Response.json(old));
  const oldFile = old.basePath + '/' + old.files.creatures;
  saved.set(oldFile, Response.json([]));
  const next = { ...old, releaseSequence: 6, releaseBase: '/data/releases/6', planetSchema:'1.2.0', hash:'0123456789', basePath:'/data/v/0123456789' };
  let live = next, broken = true;
  const { request } = worker(url => {
    if (url.startsWith(path)) return Response.json(live);
    if (broken && url.endsWith('/creatures.json')) return Response.json({invalid:true});
    return new Response(read(url.replace(next.basePath, old.basePath)),{headers:{'content-type':'application/json'}});
  },storage);
  const probe = async () => (await request(path+'?foreground=1')).json();
  assert.equal((await probe()).hash,old.hash);
  assert.equal((await saved.get(path).clone().json()).hash,old.hash);
  broken=false;
  assert.equal((await probe()).hash,next.hash);
  assert.ok(saved.has(`${next.basePath}/${next.files.creatures}`));
  assert.ok(saved.has(oldFile));
  for (live of [old, {...next, hash:old.hash,basePath:old.basePath}, {...next,planetSchema:'2.0.0'}]) {
    assert.equal((await probe()).hash,next.hash);
  }
  assert.equal(request(next.basePath+'/consignment-catalog.json'),undefined);
  assert.equal(request(next.releaseBase+'/data/market/catalog.json'),undefined);
});
