import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { deflateSync } from "node:zlib";
import * as webCodec from "../src/lib/journal-backup.ts";
import * as crops from "../functions/api/market/crops/index.ts";
import * as shop from "../functions/api/market/shop/index.ts";
import * as share from "../functions/api/journal-share/index.ts";
import * as sync from "../functions/api/market/import.ts";
import { onRequestGet as stateHandler } from "../functions/api/market/state.ts";
import { onRequestPost as likeHandler } from "../functions/api/market/like.ts";
import { onRequestPost as reportHandler } from "../functions/api/market/report.ts";
import { onRequestPost as sessionHandler } from "../functions/api/mp/session.ts";
import { signMpSession, verifyMpSession } from "../functions/_lib/mp-session.ts";
import { RATE_LIMIT_WINDOW_MS } from "../functions/_lib/http.ts";
import { resetSchemaCache } from "../functions/_lib/schema.ts";

// 加载 uni 条件编译后的客户端。两套模块各用自己的会话和 Vue 状态。
const app = new URL("../apps/uni/src/", import.meta.url);
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const parent = context.parentURL && new URL(context.parentURL);
    if (parent?.href.startsWith(app.href) && specifier.startsWith(".")) {
      const url = new URL(specifier, parent);
      if (url.href.startsWith(app.href)) {
        if (!/\.(ts|vue)$/.test(url.pathname)) url.pathname += ".ts";
        url.search = parent.search;
        return { url: url.href, shortCircuit: true };
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.startsWith(app.href)) return next(url, context);
    const file = new URL(url);
    const target = file.searchParams.get("target");
    let source = readFileSync(file, "utf8");
    if (file.pathname.endsWith("/WikiLink.vue")) {
      return { format: "module", source: "export default {}", shortCircuit: true };
    }
    if (file.pathname.endsWith("/JournalPanel.vue")) {
      source = source.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1]
        + "\nexport { pending, preview, message, previewInput, cancelImport, confirmImport };";
      source = 'const defineProps = <T>() => ({ metrics: [] }) as T;\n'
        + 'const defineEmits = <T>() => (...args: unknown[]) => {};\n' + source;
    }
    source = source.replace(/^\s*\/\/\s*#(ifdef|ifndef) H5\s*\r?\n([\s\S]*?)^\s*\/\/\s*#endif\s*$/gm,
      (_, condition, block) => (target === "h5") === (condition === "ifdef") ? block : "");
    return { format: "module", source: stripTypeScriptTypes(source, { mode: "transform" }), shortCircuit: true };
  },
});

const appImport = (file, target) => import(new URL(`${file}?target=${target}`, app).href);
const [h5, mp, miniCodec, h5Market, mpMarket, h5Panel, mpPanel, h5Profile, mpProfile] = await Promise.all([
  appImport("shared/journal.ts", "h5"), appImport("shared/journal.ts", "mp"),
  appImport("shared/journal-backup-codec.ts", "mp"),
  appImport("shared/market-api.ts", "h5"), appImport("shared/market-api.ts", "mp"),
  appImport("components/JournalPanel.vue", "h5"), appImport("components/JournalPanel.vue", "mp"),
  appImport("shared/market-profile.ts", "h5"), appImport("shared/market-profile.ts", "mp"),
]);
hooks.deregister();

const wish = {
  kind: "creatures", id: "3", name: "月光锦鲤", sub: "小团子的心愿",
  href: "/creatures/3/#habitat", icon: "/assets/demo.png.webp", tags: ["河流", "稀有"], tagColors: ["blue", "gold"],
};
const v3 = {
  version: 3, dataVersion: "脱敏旧档", collected: { creatures: ["1", "3", "夏夜"], cooking: ["9"] },
  wishlist: [wish], craftBag: { 1001: 2, 1002: 8 },
};
const migrated = { ...v3, version: 4, creatureStars: {} };
const v4 = {
  ...migrated, dataVersion: "脱敏新档", collected: { creatures: ["1", "2", "3"], furniture: ["1001"] },
  wishlist: [{ ...wish, name: "月光鲤鱼", sub: "小团子的新心愿" },
    { ...wish, kind: "furniture", id: "1001", name: "原木椅", href: "/furniture/#item-1001", tags: ["家具"] }],
  craftBag: { 1001: 4, 1003: 1 }, creatureStars: { 1: 1, 2: 2, 3: 3, 4: 0 },
};
const packedV3 = [3, v3.dataVersion, [["creatures", ["BC", "夏夜"]], ["cooking", "J"]],
  [[wish.kind, wish.id, wish.name, wish.sub, wish.href, wish.icon, wish.tags, wish.tagColors]], v3.craftBag];
const zlibToken = data => "z" + deflateSync(data).toString("base64url");
const plain = value => JSON.parse(JSON.stringify(value));
const journalFields = ({ collected, wishlist, craftBag, creatureStars }) => ({ collected, wishlist, craftBag, creatureStars });

function localStores(t) {
  const web = new Map();
  const mini = new Map();
  let failKey;
  function check(key) {
    if (key !== failKey) return;
    failKey = undefined;
    throw new Error("模仿存储空间不足");
  }
  const localStorage = {
    getItem: key => web.get(key) ?? null,
    setItem(key, value) { check(key); web.set(key, value); },
    removeItem: key => web.delete(key),
  };
  const uni = {
    getStorageSync: key => mini.has(key) ? structuredClone(mini.get(key)) : "",
    setStorageSync(key, value) { check(key); mini.set(key, structuredClone(value)); },
    removeStorageSync: key => mini.delete(key),
    base64ToArrayBuffer: value => Uint8Array.from(Buffer.from(value, "base64")).buffer,
    arrayBufferToBase64: value => Buffer.from(value).toString("base64"),
  };
  Object.assign(globalThis, { window: { localStorage }, localStorage, uni });
  t.after(() => { delete globalThis.window; delete globalThis.localStorage; delete globalThis.uni; });
  return { web, mini, failOn: key => { failKey = key; }, uni };
}

test("V3 JSON/压缩档迁移，V4 Web 与 fflate 双向互通并逐字段还原", async t => {
  localStores(t);
  const oldToken = zlibToken(JSON.stringify(packedV3));
  assert.deepEqual(await h5.resolveShareInput(JSON.stringify(v3)), migrated);
  assert.deepEqual(await mp.resolveShareInput(oldToken), migrated);
  assert.deepEqual(await webCodec.decodeBackup(oldToken), migrated);
  const web = await webCodec.encodeBackup(v4);
  const mini = miniCodec.encodeMiniBackup(v4);
  assert.deepEqual(miniCodec.decodeMiniBackup(web), v4);
  assert.deepEqual(await webCodec.decodeBackup(mini), v4);
  assert.deepEqual(await h5.resolveShareInput(webCodec.importLink(mini)), v4);
  const fragmented = `${webCodec.IMPORT_ORIGIN}/?import=z#${web.slice(1)}`;
  assert.deepEqual(await mp.resolveShareInput(fragmented), v4);
  assert.deepEqual(await h5.resolveShareInput(fragmented), v4);
});

test("损坏内容、zlib 校验和、无效 UTF-8 和超过 16 MiB 解压上限", async t => {
  localStores(t);
  for (const client of [h5, mp]) {
    await assert.rejects(client.resolveShareInput("{破损"), /备份格式有误/);
    await assert.rejects(client.resolveShareInput("https://example.test/?import=zAAA"), /请输入有效/);
    await assert.rejects(client.resolveShareInput('{"version":4}'), /备份格式有误/);
  }
  const good = Buffer.from((await webCodec.encodeBackup(v4)).slice(1), "base64url");
  const corrupt = Buffer.from(good);
  corrupt[corrupt.length - 1] ^= 1;
  const invalidUtf8 = Buffer.from(JSON.stringify(packedV3).replace("脱敏旧档", "X"));
  invalidUtf8[invalidUtf8.indexOf(88)] = 0xff;
  const tooLarge = zlibToken(Buffer.alloc(webCodec.MAX_BACKUP_BYTES + 1, 32));
  for (const decode of [webCodec.decodeBackup, async token => miniCodec.decodeMiniBackup(token)]) {
    await assert.rejects(decode("z" + corrupt.toString("base64url")), /无效或已被截断/);
    await assert.rejects(decode("z" + good.subarray(0, -6).toString("base64url")), /无效或已被截断/);
    await assert.rejects(decode(zlibToken(invalidUtf8)), /无效或已被截断/);
    await assert.rejects(decode(tooLarge), /备份太大/);
  }
  const boundary = Buffer.from(JSON.stringify(packedV3));
  assert.deepEqual(miniCodec.decodeMiniBackup(zlibToken(Buffer.concat([
    boundary, Buffer.alloc(webCodec.MAX_BACKUP_BYTES - boundary.length, 32),
  ]))), migrated);
});

test("H5 和小程序的实际面板取消不写入，恢复失败回滚原有键和字段", async t => {
  const { web, mini, failOn } = localStores(t);
  for (const [client, panel, storage] of [[h5, h5Panel, web], [mp, mpPanel, mini]]) {
    client.restoreJournal(migrated);
    storage.delete("pp_wiki_creature_stars");
    const before = [...storage];
    await panel.previewInput(JSON.stringify(v4));
    const preview = plain(panel.preview.value);
    assert.deepEqual(preview.collections.find(row => row.label === webCodec.labels.creatures),
      { label: "动物", current: 3, incoming: 3, added: 1, removed: 1 });
    assert.deepEqual(preview.stars.map(row => [row.current, row.incoming, row.added, row.removed]), [[0, 1, 1, 0], [0, 1, 1, 0], [0, 1, 1, 0]]);
    assert.deepEqual(preview.wishlist, { label: "心愿单", current: 1, incoming: 2, added: 1, removed: 0, updated: 1 });
    assert.deepEqual(preview.quantities, [{ id: "1001", before: 2, after: 4 }, { id: "1002", before: 8, after: 0 }, { id: "1003", before: 0, after: 1 }]);
    assert.deepEqual([...storage], before);
    panel.cancelImport();
    assert.equal(panel.pending.value, undefined);
    assert.deepEqual(plain(client.state), journalFields(migrated));
    assert.deepEqual([...storage], before);

    // 配额错误发生于最后一个字段，此前写入的三个键必须恢复。
    await panel.previewInput(JSON.stringify(v4));
    failOn("pp_wiki_creature_stars");
    panel.confirmImport();
    assert.match(panel.message.value, /无法写入手账/);
    assert.deepEqual([...storage], before);
    assert.deepEqual(plain(client.state), journalFields(migrated));
    assert.deepEqual(plain(panel.pending.value), v4);
    panel.confirmImport();
    assert.deepEqual(plain(client.state), journalFields(v4));
    assert.equal(panel.pending.value, undefined);
    client.reloadJournal();
    assert.deepEqual(plain(client.state), journalFields(v4));
  }
  const profile = { nick: "脱敏谷民", starCode: "STAR", uid: "000123" };
  web.set("pp_wiki_market_profile", JSON.stringify(profile));
  assert.deepEqual(h5Profile.readMarketProfile(), profile);
  h5Profile.saveMarketProfile({ ...profile, uid: "456" });
  assert.equal(JSON.parse(web.get("pp_wiki_market_profile")).uid, "456");
  mpProfile.saveMarketProfile(profile);
  assert.deepEqual(mpProfile.readMarketProfile(), profile);
});

const origin = "https://stage4.test";
const webHeaders = { origin, "cf-connecting-ip": "192.0.2.1" };
const miniHeaders = { "cf-connecting-ip": "192.0.2.1" };
const handlers = new Map([
  ["GET /api/market/crops", crops.onRequestGet], ["POST /api/market/crops", crops.onRequestPost],
  ["GET /api/market/shop", shop.onRequestGet], ["POST /api/market/shop", shop.onRequestPost],
  ["GET /api/market/state", stateHandler], ["POST /api/market/like", likeHandler], ["POST /api/market/report", reportHandler],
  ["GET /api/journal-share", share.onRequestGet], ["POST /api/journal-share", share.onRequestPost],
  ["GET /api/market/import", sync.onRequestGet], ["POST /api/market/import", sync.onRequestPost],
  ["POST /api/mp/session", sessionHandler],
]);
const catalog = {
  version: 1, crops: { priceMin: 1, priceMax: 99, galaxies: [], crops: [
    { cropId: 101, name: "云麦", icon: null, galaxyId: null, priceMin: 10, priceMax: 90 },
    { cropId: 102, name: "星豆", icon: null, galaxyId: null, priceMin: 20, priceMax: 80 },
  ] },
  shop: { items: [
    { itemId: 201, name: "星灯", icon: null, price: 30, tabs: ["家具"] },
    { itemId: 202, name: "星椅", icon: null, price: 40, tabs: ["家具"] },
  ] },
};

function localMarket(t) {
  resetSchemaCache();
  const db = new DatabaseSync(":memory:");
  t.after(() => { db.close(); resetSchemaCache(); });
  const kv = new Map();
  const links = new Map();
  let codeNumber = 0;
  function prepare(sql, args = []) {
    return {
      bind: (...values) => prepare(sql, values),
      run: async () => ({ success: true, meta: db.prepare(sql).run(...args) }),
      first: async () => db.prepare(sql).get(...args) ?? null,
      all: () => ({ results: db.prepare(sql).all(...args), success: true }),
    };
  }
  const env = {
    MARKET_DEV: "1", MARKET_SYNC_API_TOKEN: "a".repeat(64), SLINK_ADMIN_TOKEN: "local-short-links",
    DB: {
      prepare,
      async batch(statements) {
        db.exec("BEGIN");
        try {
          const result = statements.map(statement => statement.all());
          db.exec("COMMIT");
          return result;
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
      },
    },
    KV: {
      get: async (key, type) => kv.has(key) ? type === "json" ? JSON.parse(kv.get(key)) : kv.get(key) : null,
      put: async (key, value) => { kv.set(key, value); },
      delete: async key => { kv.delete(key); },
    },
    ASSETS: { fetch: async url => {
      assert.equal(new URL(url).pathname, "/data/market/catalog.json");
      return Response.json(catalog);
    } },
    SLINK: { fetch: async (url, init) => {
      const { pathname } = new URL(url);
      assert.equal(init.redirect, "manual");
      if (init.method === "POST") {
        assert.equal(pathname, "/api/links");
        assert.equal(init.headers.Authorization, "Bearer " + env.SLINK_ADMIN_TOKEN);
        const { url, length } = JSON.parse(init.body);
        assert.equal(length, 6);
        const code = "J" + String(++codeNumber).padStart(5, "0");
        links.set(code, url);
        return Response.json({ code }, { status: 201 });
      }
      assert.equal(init.method, "HEAD");
      const location = links.get(pathname.slice(1));
      return location ? new Response(null, { status: 302, headers: { location } }) : new Response(null, { status: 404 });
    } },
  };
  async function request(path, { method = "GET", body, headers } = {}) {
    const url = new URL(path, origin);
    assert.equal(url.origin, origin);
    const handler = handlers.get(`${method} ${url.pathname}`);
    assert.ok(handler, url.pathname);
    const waits = [];
    const response = await handler({
      env, params: {}, waitUntil: promise => waits.push(promise),
      request: new Request(url, { method, headers, body: typeof body === "string" ? body : JSON.stringify(body) }),
    });
    await Promise.all(waits);
    return response;
  }
  return { request, env, kv, links, db };
}

async function errorCode(promise, status, code) {
  const response = await promise;
  assert.equal(response.status, status);
  assert.equal((await response.json()).error.code, code);
}

test("双端真实 Functions 联测，含报价冲突、计数撤销、周期、缓存、分享码和旧同步鉴权", async t => {
  const { uni } = localStores(t);
  const { request, env, kv, links } = localMarket(t);
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-07T04:30:00Z") });
  let loginCount = 0;
  let rejectOnce = false;
  const loginTokens = [];
  uni.login = async ({ provider }) => {
    assert.equal(provider, "weixin");
    loginCount++;
    return { code: "dev:user1" };
  };
  uni.request = async ({ url, method, header, data }) => {
    const path = new URL(url).pathname + new URL(url).search;
    const headers = { ...miniHeaders, ...header };
    if (rejectOnce && headers.Authorization) {
      rejectOnce = false;
      headers.Authorization = "Bearer mp.invalid";
    }
    const response = await request(path, { method, headers, body: data });
    const value = await response.json();
    if (path === "/api/mp/session" && response.ok) loginTokens.push(value.token);
    return { statusCode: response.status, data: value };
  };
  t.mock.method(globalThis, "fetch", (path, { headers, ...options }) => request(path, { ...options, headers: { ...webHeaders, ...headers } }));
  const profile = { nick: "网页谷民", starCode: "WEB", uid: "100" };
  const mpProfile = { nick: "小程序谷民", starCode: "MINI", uid: "200" };
  const quote = { profile, entries: [{ cropId: 101, price: 42 }] };
  const periods = await h5Market.marketState();
  assert.deepEqual(await mpMarket.marketState(), periods);
  assert.equal(periods.crop.period, "2026-12-07-1");
  assert.equal(periods.shop.period, "2026-12-07");
  await errorCode(request("/api/market/crops", { body: quote, method: "POST", headers: miniHeaders }), 403, "FORBIDDEN_ORIGIN");
  const { post } = await h5Market.publishCrops(quote);
  assert.deepEqual((await mpMarket.marketList("crops")).posts, [post]);
  assert.equal(loginCount, 0);
  for (const [kind, field] of [["like", "likes"], ["report", "reports"]]) {
    assert.deepEqual(await mpMarket.reactToMarket(kind, post.id, 101, true), { active: true, count: 1 });
    assert.equal((await h5Market.marketList("crops")).posts[0].entries[0][field], 1);
    assert.deepEqual(await mpMarket.reactToMarket(kind, post.id, 101, false), { active: false, count: 0 });
    assert.equal((await h5Market.marketList("crops")).posts[0].entries[0][field], 0);
  }
  assert.equal(loginCount, 1);
  await h5Market.reactToMarket("like", post.id, 101, true);
  assert.deepEqual(await mpMarket.reactToMarket("like", post.id, 101, true), { active: true, count: 2 });
  assert.deepEqual(await mpMarket.reactToMarket("like", post.id, 101, false), { active: false, count: 1 });
  assert.deepEqual(await h5Market.reactToMarket("like", post.id, 101, false), { active: false, count: 0 });

  rejectOnce = true;
  const miniQuote = { profile: mpProfile, entries: [{ cropId: 102, price: 29 }] };
  const miniPost = (await mpMarket.publishCrops(miniQuote)).post;
  assert.equal(loginCount, 2);
  assert.equal(loginTokens.length, 2);
  assert.ok((await h5Market.marketList("crops")).posts.some(row => row.id === miniPost.id && row.entries[0].price === 29));
  const shopPost = (await mpMarket.publishShop({ profile: mpProfile, items: [{ itemId: 201 }] })).post;
  assert.equal((await mpMarket.publishShop({ profile: mpProfile, items: [{ itemId: 202 }] })).post.id, shopPost.id);
  assert.deepEqual((await h5Market.marketList("shop")).posts[0].items.map(item => item.itemId), [201, 202]);
  assert.deepEqual((await h5Market.marketList("shop")).posts[0].profile, mpProfile);
  t.mock.timers.tick(1);
  const conflict = { ...miniQuote, entries: [{ cropId: 102, price: 51 }] };
  await assert.rejects(mpMarket.publishCrops(conflict), { status: 409, code: "REPLACE_CONFIRM" });
  const price = async fresh => (await h5Market.marketList("crops", fresh)).posts.find(row => row.id === miniPost.id).entries[0].price;
  assert.equal(await price(true), 29);
  assert.equal((await mpMarket.publishCrops({ ...conflict, confirmReplace: true })).post.id, miniPost.id);
  assert.equal(await price(true), 51);

  const key = `market:v1:crops:${periods.crop.period}`;
  const cached = await h5Market.marketList("crops");
  cached.posts.find(row => row.id === miniPost.id).entries[0].price = -1;
  kv.set(key, JSON.stringify({ ...cached, expiresAt: Date.now() + 60_000 }));
  assert.equal(await price(false), -1);
  assert.equal(await price(true), 51);
  assert.equal(await price(false), -1);

  const expired = await signMpSession("dev:user1", env, Date.now() - 7_200_000);
  const valid = await signMpSession("dev:user2", env);
  const final = valid.token.slice(-1);
  const forged = valid.token.slice(0, -1) + (final === "A" ? "B" : "A");
  for (const token of [expired.token, forged]) {
    await errorCode(request("/api/market/crops", { method: "POST", body: quote, headers: { ...webHeaders, Authorization: "Bearer " + token } }),
      401, "INVALID_SESSION");
  }
  assert.deepEqual(await verifyMpSession(new Request(origin, { headers: { Authorization: "Bearer legacy" } }), env), null);
  await errorCode(request("/api/journal-share", { method: "POST", body: "zAbcd", headers: { Authorization: "Bearer " + forged } }),
    401, "INVALID_SESSION");

  const code = await mp.createShareCode(v4);
  assert.match(code, /^[\w-]{6}$/);
  assert.deepEqual(await h5.resolveShareInput(code), v4);
  links.set("OldV3X", webCodec.importLink(zlibToken(JSON.stringify(packedV3))));
  assert.deepEqual(await mp.resolveShareInput("OldV3X"), migrated);
  const large = { ...v4, collected: { ...v4.collected, furniture: Array.from({ length: 350 }, (_, i) =>
    createHash("sha256").update(String(i)).digest("hex")) } };
  const largeCode = await h5.createShareCode(large);
  const ref = webCodec.importValue(new URL(links.get(largeCode)));
  assert.match(ref, webCodec.REF_PATTERN);
  assert.ok(kv.has("journal-backup:" + ref.slice(1)));
  assert.deepEqual(await mp.resolveShareInput(largeCode), large);
  assert.deepEqual(await h5.resolveShareInput(ref), large);
  assert.deepEqual(await mp.resolveShareInput(webCodec.importLink(ref)), large);
  const longLink = webCodec.importLink(miniCodec.encodeMiniBackup(large));
  assert.match(longLink, /\?import=z#/);
  assert.deepEqual(await h5.resolveShareInput(longLink), large);

  const syncHeaders = { Authorization: "Bearer " + env.MARKET_SYNC_API_TOKEN };
  assert.equal((await request("/api/market/import", { headers: syncHeaders })).status, 200);
  await errorCode(request("/api/market/import", { headers: { Authorization: "Bearer " + valid.token } }), 401, "UNAUTHORIZED");
  const batch = { channel: "crops", capturedAt: Date.now(), posts: [{ ...quote, at: Date.now(), profile: { ...profile, uid: "300" } }] };
  const imported = await request("/api/market/import", { method: "POST", body: batch, headers: syncHeaders });
  assert.deepEqual(await imported.json(), { inserted: 1, merged: 0, skipped: 0, invalid: 0 });
  await errorCode(request("/api/market/import", { method: "POST", body: { ...batch, capturedAt: Date.now() - 900_001 }, headers: syncHeaders }),
    409, "EXPIRED_IMPORT");
  t.mock.timers.setTime(Date.parse("2026-12-07T12:01:00Z"));
  assert.deepEqual((await h5Market.marketList("crops")).posts, []);
  assert.equal((await mpMarket.marketState()).crop.period, "2026-12-07-2");
});

test("微信会话限流按用户，浏览器 IP 限流和生产密钥检查保持有效", async t => {
  const { request, env } = localMarket(t);
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-07T08:00:10Z") });
  const endpoint = "/api/mp/session";
  const login = code => request(endpoint, { method: "POST", body: { code } });
  const first = await login("dev:one");
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("Cache-Control"), "no-store");
  const { token, expiresAt } = await first.json();
  assert.equal(expiresAt, Date.now() + 7_200_000);
  const second = (await (await login("dev:two")).json()).token;
  await errorCode(login("ordinary-wx-code"), 503, "WX_NOT_CONFIGURED");
  env.MARKET_DEV = undefined;
  await errorCode(login("dev:one"), 503, "MP_SESSION_DISABLED");
  env.MP_SESSION_SECRET = "test-production-secret";
  await errorCode(login("dev:one"), 503, "WX_NOT_CONFIGURED");
  env.MARKET_DEV = "1";
  delete env.MP_SESSION_SECRET;
  const body = { profile: { nick: "测试", starCode: "LOCAL", uid: "" }, entries: [{ cropId: 101, price: 21 }] };
  const write = headers => request("/api/market/crops", { method: "POST", headers, body });
  const auth = token => ({ ...miniHeaders, Authorization: "Bearer " + token });
  for (let i = 0; i < 20; i++) assert.equal((await write(auth(token))).status, 201);
  await errorCode(write({ ...auth(token), "cf-connecting-ip": "192.0.2.2" }), 429, "RATE_LIMITED");
  assert.equal((await write(auth(second))).status, 201);
  t.mock.timers.tick(RATE_LIMIT_WINDOW_MS);
  assert.equal((await write(auth(token))).status, 201);
  const backup = await webCodec.encodeBackup(v4);
  const writeShare = headers => request("/api/journal-share", { method: "POST", body: backup, headers });
  for (let i = 0; i < 20; i++) assert.equal((await writeShare(auth(token))).status, 200);
  await errorCode(writeShare(auth(token)), 429, "RATE_LIMITED");
  assert.equal((await writeShare(auth(second))).status, 200);

  env.MARKET_DEV = undefined;
  env.MP_SESSION_SECRET = "test-production-secret";
  for (let i = 0; i < 20; i++) assert.equal((await write(webHeaders)).status, 201);
  await errorCode(write(webHeaders), 429, "RATE_LIMITED");
  assert.equal((await write({ ...webHeaders, "cf-connecting-ip": "192.0.2.3" })).status, 201);
  await errorCode(write({ ...webHeaders, origin: "https://foreign.test" }), 403, "FORBIDDEN_ORIGIN");

  env.WX_APPID = "isolated-appid";
  env.WX_APP_SECRET = "isolated-key";
  t.mock.method(globalThis, "fetch", async url => {
    const target = new URL(url);
    assert.equal(target.origin + target.pathname, "https://api.weixin.qq.com/sns/jscode2session");
    assert.equal(target.searchParams.get("appid"), env.WX_APPID);
    assert.equal(target.searchParams.get("secret"), env.WX_APP_SECRET);
    assert.equal(target.searchParams.get("js_code"), "mock-wechat-code");
    assert.equal(target.searchParams.get("grant_type"), "authorization_code");
    return Response.json({ openid: "mock-openid" });
  });
  const prod = await login("mock-wechat-code");
  assert.equal(prod.status, 200);
  const production = (await prod.json()).token;
  const subject = await verifyMpSession(new Request(origin, { headers: auth(production) }), env);
  assert.deepEqual(subject, { subject: "mp:" + createHash("sha256").update("mock-openid").digest("hex") });
});
