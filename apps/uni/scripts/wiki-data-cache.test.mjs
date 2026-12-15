import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { buildWikiData } from "../../../scripts/build-wiki-data.mjs";

const sha = body => createHash("sha256").update(body).digest("hex");
const dir = "wxfile://usr/wiki-data-v1";
const files = new Map();
const calls = [];
let network, online, failWrites;
const fs = {
  mkdirSync(path) { assert.equal(path, dir); },
  stat({ path, success }) {
    assert.equal(path, dir);
    success({ stats: [...files].filter(([key]) => key.startsWith(dir + "/")).map(([key, value]) => ({
      path: key.slice(dir.length), stats: { size: Buffer.byteLength(value), lastAccessedTime: 1 },
    })) });
  },
  readFile({ filePath, success, fail }) { files.has(filePath) ? success({ data: files.get(filePath) }) : fail(); },
  writeFile({ filePath, data, success, fail }) {
    if (failWrites) return fail(new Error("quota"));
    files.set(filePath, data);
    success();
  },
  getFileInfo({ filePath, digestAlgorithm, success }) {
    assert.equal(digestAlgorithm, "sha256");
    success({ digest: sha(files.get(filePath)) });
  },
  renameSync(from, to) { files.set(to, files.get(from)); files.delete(from); },
  unlinkSync(path) { assert.ok(path.startsWith(dir + "/")); files.delete(path); },
};
const hooks = registerHooks({
  resolve(name, context, next) {
    if (context.parentURL?.includes("/apps/uni/src/shared/")) {
      if (name === "./http") return { url: "data:text/javascript,export const fetchJson=path=>globalThis.requestData(path)", shortCircuit: true };
      if (name === "./performance" || name === "./data-cache") return next(name + ".ts", context);
    }
    return next(name, context);
  },
});
let generation = 0;
const start = () => import(`../src/shared/data.ts?session=${++generation}`);
function version(char, legacy = false) {
  const hash = char.repeat(10);
  const basePath = `/data/v/${hash}`;
  const data = { "home.json": { season: char }, "guides/test.json": { text: "共享" }, "chunk.json": [{ version: char }] };
  const manifest = { schemaVersion: 1, dataVersion: char, hash, basePath,
    files: { home: "home.json", decoration: "guides/test.json", furnitureChunks: ["chunk.json"], appearanceChunks: [] } };
  if (!legacy) manifest.fileHashes = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, sha(JSON.stringify(v))]));
  return { "/data/manifest.json": manifest, ...Object.fromEntries(Object.entries(data).map(([k, v]) => [basePath + "/" + k, v])) };
}

test.beforeEach(() => {
  files.clear(); calls.length = 0; network = "wifi"; online = version("a"); failWrites = false;
  globalThis.wx = { env: { USER_DATA_PATH: "wxfile://usr" } };
  globalThis.uni = { getFileSystemManager: () => fs, getNetworkType: ({ success }) => success({ networkType: network }) };
  globalThis.requestData = async path => {
    calls.push(path);
    if (!online[path]) throw new Error("offline");
    return online[path];
  };
});
test.after(() => { hooks.deregister(); delete globalThis.wx; delete globalThis.uni; delete globalThis.requestData; });

test("并发去重，预加载不登记为访问，断网重启从文件恢复", async () => {
  const { performanceSnapshot } = await import("../src/shared/performance.ts");
  const api = await start();
  await Promise.all([api.loadManifest(), api.loadVersionedData("home", { prefetch: true }), api.loadVersionedData("home"),
    api.loadChunk("furniture", 0), api.loadChunk("furniture", 0)]);
  await setImmediate();
  assert.equal(calls.length, 3);
  assert.equal(performanceSnapshot().filter(e => e.name === "data:open").length, 1);
  online = {}; calls.length = 0;
  const offline = await start();
  assert.deepEqual(await offline.loadVersionedData("home"), { season: "a" });
  assert.deepEqual(await offline.loadChunk("furniture", 0), [{ version: "a" }]);
  await assert.rejects(offline.loadChunk("furniture", 2), RangeError);
  assert.deepEqual(calls, ["/data/manifest.json"]);
});

test('实际构建数据支持五个图鉴重复进入及断网重启，不重新下载列表', async () => {
  const manifest = JSON.parse(readFileSync('dist-h5/data/manifest.json', 'utf8'));
  const keys = ['creaturesIndex', 'shop', 'gardening', 'loomix-shopping', 'cooking'];
  online = { '/data/manifest.json': manifest };
  for (const key of keys) {
    const path = `${manifest.basePath}/${manifest.files[key === 'cooking' ? 'cookingIndex' : key]}`;
    online[path] = JSON.parse(readFileSync('dist-h5' + path, 'utf8'));
  }
  const visit = api => Promise.all(keys.map(key => key === 'creaturesIndex' ? api.loadListData('creatures') : api.loadVersionedData(key)));
  const first = await start();
  const lists = await visit(first);
  await setImmediate();
  assert.equal(calls.length, keys.length + 1);
  calls.length = 0;
  (await visit(first)).forEach((list, i) => assert.equal(list, lists[i]));
  assert.deepEqual(calls, []);
  online = {}; network = 'none';
  assert.deepEqual(await visit(await start()), lists);
  assert.deepEqual(calls, ['/data/manifest.json']);
});

test("后台仅更新已缓存的变更，当前会话分块固定版本，下一次启动启用新版", async () => {
  const first = await start();
  await Promise.all([first.loadVersionedData("home"), first.loadVersionedData("decoration"), first.loadChunk("furniture", 0)]);
  await setImmediate();
  online = version("b"); calls.length = 0;
  const second = await start();
  assert.equal((await second.loadVersionedData("home")).season, "a");
  await setImmediate();
  assert.equal((await second.loadChunk("furniture", 0))[0].version, "a");
  assert.deepEqual(calls, ["/data/manifest.json", "/data/v/bbbbbbbbbb/home.json", "/data/v/bbbbbbbbbb/chunk.json"]);
  online = {};
  const next = await start();
  assert.equal((await next.loadVersionedData("home")).season, "b");
  assert.equal((await next.loadChunk("furniture", 0))[0].version, "b");
  assert.equal((await next.loadVersionedData("decoration")).text, "共享");
});

test("旧路径下线时只读取新版摘要相同的文件，不混用新版分块", async () => {
  await (await start()).loadVersionedData("home");
  await setImmediate();
  online = version("b");
  const api = await start();
  await api.loadManifest();
  await setImmediate();
  assert.deepEqual(await api.loadVersionedData("decoration"), { text: "共享" });
  await assert.rejects(api.loadChunk("furniture", 0), /重新打开/);
  assert.equal(calls.at(-1), "/data/v/aaaaaaaaaa/chunk.json");
  await setImmediate();
});

function catalogVersion(char, legacy) {
  const release = version(char, legacy);
  const m = release["/data/manifest.json"];
  for (const key of ["furnitureIndex", "furnitureSets", "neighbors", ...legacy ? [] : ["neighborsIndex"]]) {
    const name = `${key}-${char}.json`;
    m.files[key] = name;
    const data = [{ key, version: char }];
    release[`${m.basePath}/${name}`] = data;
    if (!legacy) m.fileHashes[name] = sha(JSON.stringify(data));
  }
  return release;
}

test("无摘要旧路径 404 时等待在途刷新，独立页面与首次打开的图鉴组可用新版", async () => {
  online = catalogVersion("a", true);
  await (await start()).loadVersionedData("home");
  await setImmediate();
  online = catalogVersion("b", false); calls.length = 0;
  const pending = Promise.withResolvers();
  const request = globalThis.requestData;
  globalThis.requestData = async path => {
    if (path === "/data/manifest.json") await pending.promise;
    return request(path);
  };
  const api = await start();
  const loads = Promise.all([api.loadVersionedData("decoration"), api.loadVersionedData("furnitureIndex"),
    api.loadVersionedData("furnitureSets"), api.loadListData("neighbors")]);
  await setImmediate();
  pending.resolve();
  const [guide, index, sets, list] = await loads;
  assert.equal(guide.text, "共享");
  assert.equal(index[0].version, "b"); assert.equal(sets[0].version, "b");
  assert.equal(list[0].key, "neighborsIndex");
  assert.equal((await api.loadVersionedData("neighbors"))[0].version, "b");
  assert.equal((await api.loadChunk("furniture", 0))[0].version, "b");
  assert.equal((await api.loadVersionedData("home")).season, "a");
  assert.equal(calls.filter(path => path === "/data/manifest.json").length, 1);
  await setImmediate();
});

test("并发套装与索引一个回退后，迟到的旧版结果按胜出版本重读", async () => {
  online = catalogVersion("a", true);
  const api = await start();
  await api.loadManifest();
  await setImmediate();
  online = catalogVersion("b", false);
  const pending = Promise.withResolvers();
  const request = globalThis.requestData;
  globalThis.requestData = async path => {
    if (path.endsWith("furnitureSets-a.json")) return pending.promise;
    if (path.endsWith("furnitureIndex-a.json")) throw new Error(`HTTP 404 · ${path}`);
    return request(path);
  };
  const sets = api.loadVersionedData("furnitureSets");
  const index = await api.loadVersionedData("furnitureIndex");
  pending.resolve([{ version: "a" }]);
  assert.equal(index[0].version, "b");
  assert.equal((await sets)[0].version, "b");
  await setImmediate();
});

test("旧索引已交付时拒绝改用新版分块和套装", async () => {
  online = catalogVersion("a", true);
  await (await start()).loadVersionedData("furnitureIndex");
  await setImmediate();
  online = catalogVersion("b", false); network = "4g"; calls.length = 0;
  const api = await start();
  assert.equal((await api.loadVersionedData("furnitureIndex"))[0].version, "a");
  await assert.rejects(api.loadChunk("furniture", 0), /重新打开/);
  await assert.rejects(api.loadVersionedData("furnitureSets"), /重新打开/);
  assert.ok(!calls.some(path => path.includes("/bbbbbbbbbb/")));
  await setImmediate();
});

test("旧清单按版本隔离，小流量网络只请求清单，断网保留可用旧版", async () => {
  online = version("a", true);
  await (await start()).loadVersionedData("home");
  await setImmediate();
  network = "4g"; calls.length = 0; online = version("b");
  await (await start()).loadManifest();
  await setImmediate();
  assert.deepEqual(calls, ["/data/manifest.json"]);
  online = {}; network = "none";
  assert.equal((await (await start()).loadVersionedData("home")).season, "a");
  online = version("b"); network = "4g";
  assert.equal((await (await start()).loadVersionedData("home")).season, "b");
  await setImmediate();
});

test("不发布摘要错误的更新，损坏文件回源，写入失败时仍返回网络数据", async () => {
  await (await start()).loadVersionedData("home");
  await setImmediate();
  online = version("b"); online["/data/v/bbbbbbbbbb/home.json"] = { season: "wrong" };
  await (await start()).loadManifest();
  await setImmediate();
  assert.equal(JSON.parse(files.get(`${dir}/manifest.json`)).current.dataVersion, "a");
  online = version("a"); failWrites = true;
  files.set(`${dir}/${online["/data/manifest.json"].fileHashes["home.json"]}.json`, "{");
  assert.equal((await (await start()).loadVersionedData("home")).season, "a");
  await setImmediate();
  assert.ok(calls.at(-1).endsWith("/home.json"));
});

test("预算淘汰限制在图鉴目录内，保留手账和图片", async () => {
  const journal = "wxfile://usr/journal.json", image = "wxfile://usr/images/icon.webp";
  files.set(journal, "journal"); files.set(image, "image");
  const stale = `${dir}/${"c".repeat(64)}.json`;
  files.set(stale, "x".repeat(25 * 1024 * 1024));
  await (await start()).loadVersionedData("home");
  await setImmediate();
  assert.ok(!files.has(stale)); assert.equal(files.get(journal), "journal"); assert.equal(files.get(image), "image");
});

test("H5 仅内存缓存，失败可重试", async () => {
  delete globalThis.wx; online = {};
  const api = await start();
  await assert.rejects(api.loadManifest());
  online = version("a", true);
  delete online["/data/v/aaaaaaaaaa/guides/test.json"];
  await assert.rejects(api.loadVersionedData("decoration"), /offline/);
  online = version("a", true);
  assert.equal((await api.loadVersionedData("decoration")).text, "共享");
  await api.loadVersionedData("decoration");
  assert.equal(calls.length, 4);
  assert.equal(files.size, 0);
});

test("轻量列表优先读取索引，详情与旧清单保留完整文件", async () => {
  for (const legacy of [true, false]) {
    online = version(legacy ? "a" : "b", legacy);
    const m = online["/data/manifest.json"];
    for (const key of ["creatures", "neighbors"]) {
      for (const type of legacy ? [key] : [key, `${key}Index`]) {
        const name = `${type}.json`;
        m.files[type] = name;
        online[`${m.basePath}/${name}`] = [type];
        if (!legacy) m.fileHashes[name] = sha(JSON.stringify([type]));
      }
    }
    delete globalThis.wx;
    const api = await start();
    for (const key of ["creatures", "neighbors"]) {
      assert.deepEqual(await api.loadListData(key), [legacy ? key : `${key}Index`]);
      assert.deepEqual(await api.loadVersionedData(key), [key]);
    }
  }
});

test("独立版本数据构建覆盖每个文件的 SHA-256、轻量列表和首页章节", async () => {
  const output = mkdtempSync(join(tmpdir(), "wiki-data-test-"));
  try {
    const manifest = await buildWikiData(output, 0, { versionOnly: true });
    const read = name => readFileSync(join(output, "v", manifest.hash, name));
    const names = Object.values(manifest.files).flat();
    assert.deepEqual(Object.keys(manifest.fileHashes).sort(), names.sort());
    for (const name of names) assert.equal(manifest.fileHashes[name], sha(read(name)), name);
    for (const [key, fields] of Object.entries({
      creatures: "id name en cat icon desc region habitat time weather season creatureDisplayNumber inHomepageCodex codexStarScores",
      neighbors: "npcId name en avatar birthday encounterArea encounterIsland prefs giftSource letterCount",
    })) {
      const full = read(manifest.files[key]), index = read(manifest.files[`${key}Index`]);
      const included = new Set(fields.split(" "));
      assert.deepEqual(JSON.parse(index), JSON.parse(full).map(row =>
        Object.fromEntries(Object.entries(row).filter(([field]) => included.has(field)))));
      assert.ok(index.length < full.length / 2);
      console.log(`${key} ${full.length} → ${index.length} 字节`);
    }
    const neighbors = JSON.parse(read(manifest.files.neighborsIndex));
    assert.ok(neighbors.every(row => !('letters' in row)));
    assert.ok(JSON.parse(read(manifest.files.creaturesIndex)).every(row =>
      !['fishPrice', 'hasUses', 'hasAppraisal', 'seasonPreview'].some(key => key in row)));
    const { residents } = JSON.parse(read(manifest.files.fieldFriends));
    for (const row of neighbors) {
      const friend = residents.find(entry => entry.npcId === row.npcId);
      assert.equal(row.letterCount, friend?.letters.length);
      assert.equal(row.giftSource, friend?.giftSource);
    }
    assert.equal(neighbors.reduce((sum, row) => sum + (row.letterCount ?? 0), 0), 144);
    const snow = neighbors.find(row => row.npcId === 1005);
    assert.equal(snow.letterCount, 7);
    assert.equal(snow.prefs.like.length, 4);
    assert.match(snow.giftSource, /幻雪.*推导/);
    const home = JSON.parse(read(manifest.files.home)), { season } = JSON.parse(read(manifest.files.world));
    assert.equal(manifest.homeSeason, true);
    assert.deepEqual(home.season.chapters.map(c => c.id), season.chapters.map(c => c.id));
    assert.ok(Buffer.byteLength(JSON.stringify(home.season)) < 8192);
    console.log(`首页季节数据 ${Buffer.byteLength(JSON.stringify(home.season))} 字节`);
  } finally { rmSync(output, { recursive: true, force: true }); }
});
