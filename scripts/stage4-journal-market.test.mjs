import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from 'node:sqlite';
import { D1Market, saveSnapshot } from '../functions/_lib/market-d1.ts';
import { registerHooks, stripTypeScriptTypes } from "node:module";
import test from "node:test";
import { deflateSync } from "node:zlib";
import * as webCodec from "../src/lib/journal-backup.ts";
import * as consignments from "../functions/api/market/consignments/index.ts";
import { onRequestPost as soldOutHandler } from "../functions/api/market/consignments/[id]/sold-out.ts";
import { consignmentCatalog, getConsignmentPriceRange } from "../src/lib/consignment.ts";
import * as crops from "../functions/api/market/crops/index.ts";
import * as shop from "../functions/api/market/shop/index.ts";
import * as share from "../functions/api/journal-share/index.ts";
import * as uidBackup from "../functions/api/journal-backup/index.ts";
import { onRequestGet as stateHandler } from "../functions/api/market/state.ts";
import { onRequestPost as sessionHandler } from "../functions/api/mp/session.ts";
import { signMpSession, verifyMpSession } from "../functions/_lib/mp-session.ts";
import { RATE_LIMIT_WINDOW_MS } from "../functions/_lib/http.ts";
import { resetCatalogCache } from "../functions/_lib/catalog.ts";
import { cropPeriod } from "../functions/_lib/period.ts";
import { onRequest as previewGuard } from "../functions/api/_middleware.ts";
import { isShopPage } from "../src/lib/shop-page-shape.ts";

// 加载 uni 条件编译后的客户端。两套模块各用自己的会话和 Vue 状态。
const app = new URL("../apps/uni/src/", import.meta.url);
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const parent = context.parentURL && new URL(context.parentURL);
    if (parent?.href.startsWith(app.href) && specifier.startsWith(".")) {
      if (parent.pathname.endsWith('/market-warmup.ts') && specifier === './data') {
        const stub = `export const loadMarketCatalog = () => fetch('/data/market/catalog.json');
          export const loadVersionedData = key => fetch('/data/' + key);`;
        return { url: 'data:text/javascript,' + encodeURIComponent(stub), shortCircuit: true };
      }
      const url = new URL(specifier, parent);
      if (!/\.[^/]+$/.test(url.pathname)) url.pathname += ".ts";
      if (url.href.startsWith(app.href)) {
        url.search = parent.search;
        return { url: url.href, shortCircuit: true };
      }
      return next(url.href, context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.startsWith(app.href)) return next(url, context);
    const file = new URL(url);
    const target = file.searchParams.get("target");
    let source = readFileSync(file, "utf8");
    if (file.pathname.endsWith("/mobile-feed.ts")) {
      return { format: "module", source: "export const useMobileFeed = () => ({ value: false })", shortCircuit: true };
    }
    if (file.pathname.endsWith("/WikiLink.vue")) {
      return { format: "module", source: "export default {}", shortCircuit: true };
    }
    if (file.pathname.endsWith("/JournalPanel.vue")) {
      source = source.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1]
        + "\nexport { pending, preview, mode, importProfile, importCraftBag, message, previewInput, cancelImport, confirmImport, profile, syncBackup };";
      source = 'const defineProps = <T>() => ({ metrics: [] }) as T;\n'
        + 'const defineEmits = <T>() => (...args: unknown[]) => {};\n' + source;
    }
    source = source.replace(/^\s*\/\/\s*#(ifdef|ifndef) H5\s*\r?\n([\s\S]*?)^\s*\/\/\s*#endif\s*$/gm,
      (_, condition, block) => (target === "h5") === (condition === "ifdef") ? block : "");
    source = source.replace(/^\s*\/\/\s*#ifdef MP-WEIXIN\s*\r?\n([\s\S]*?)^\s*\/\/\s*#endif\s*$/gm,
      (_, block) => target === "mp" ? block : "");
    if (file.pathname.endsWith("/MarketBoard.vue")) {
      // 直接运行组件的 setup，测试用虚拟时钟调用 tick，不挂载模板或启动定时器。
      source = source.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1]
        .replace(/^import .*?(?:\.vue|NativeControls|shared\/data)";$/gm, "")
        .replace(/^defineOptions\([\s\S]*?\);/m, '')
        .replace('matchMedia("(max-width: 760px)").matches', 'false')
        .replace("onMounted, onUnmounted, ", "")
        .replace("const props = defineProps", `export function createBoard(channel) {
          const onMounted = () => {}, onUnmounted = () => {}, defineProps = () => ({ channel });
          const props = defineProps`)
        + "\nreturn { catalog, refresh, tick, groups, hasMore, error, period, personal, remember, removeLocalShopItem }; }";
    }
    if (file.pathname.endsWith("/JournalPanel.vue")) {
      source += target === "h5" ? "const chooseBackupFile = undefined;" : "const readFile = undefined;";
    }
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
const { createBoard } = await appImport("pages/mutual/MarketBoard.vue", "h5");
const webWarmup = await appImport('shared/market-warmup.ts', 'h5');
hooks.deregister();

const wish = {
  kind: "creatures", id: "3", name: "月光锦鲤", sub: "小团子的心愿",
  href: "/creatures/3/#habitat", icon: "/assets/demo.png.webp", tags: ["河流", "稀有"], tagColors: ["blue", "gold"],
};
const v3 = {
  version: 3, dataVersion: "脱敏旧档", collected: { creatures: ["1", "3", "夏夜"], cooking: ["9"] },
  wishlist: [wish], craftBag: { 1001: 2, 1002: 8 },
};
const migrated = { version: 6, scope: Object.keys(v3.collected), dataVersion: v3.dataVersion, collected: v3.collected, creatureStars: {}, cookingStars: {} };
const oldV4 = {
  version: 4, dataVersion: "脱敏四版", collected: { creatures: ["1", "2", "3"], furniture: ["1001"] },
  wishlist: [wish], craftBag: { 1001: 4 }, creatureStars: { 1: 1, 2: 2, 3: 3, 4: 0 },
};
const packedV4 = [4, oldV4.dataVersion, [["creatures", "BBB"], ["furniture", "pf"]],
  [[wish.kind, wish.id, wish.name, wish.sub, wish.href, wish.icon, wish.tags, wish.tagColors]], oldV4.craftBag, oldV4.creatureStars];
const migratedV4 = {
  version: 6, scope: Object.keys(oldV4.collected), dataVersion: oldV4.dataVersion, collected: oldV4.collected,
  creatureStars: oldV4.creatureStars, cookingStars: {},
};
const v5 = {
  version: 5, creatureStars: oldV4.creatureStars, dataVersion: "1780800",
  collected: { ...migratedV4.collected, cooking: ["10"], "design-cards": ["1002"], actions: ["1003"], titles: ["1004"] },
  cookingStars: { 10: 4 },
};
const migratedV5 = { ...v5, version: 6, scope: Object.keys(v5.collected) };
const v6 = { ...migratedV5, scope: Object.keys(webCodec.labels), creatureStars: { 1: 4, 2: 2, 3: 3 },
  profile: { nick: "云朵", starCode: "DEMO_A-1", uid: "000123" }, craftBag: { 1001: 2 } };
const packedV3 = [3, v3.dataVersion, [["creatures", ["BC", "夏夜"]], ["cooking", "J"]],
  [[wish.kind, wish.id, wish.name, wish.sub, wish.href, wish.icon, wish.tags, wish.tagColors]], v3.craftBag];
const zlibToken = data => "z" + deflateSync(data).toString("base64url");
const plain = value => JSON.parse(JSON.stringify(value));
const journalFields = ({ collected, creatureStars, cookingStars }) => ({ collected, creatureStars, cookingStars });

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

test('备份身份只自动填入唯一发布人，编辑后独立保存', t => {
  const { web, mini } = localStores(t);
  const empty = { nick: '', starCode: '', uid: '' };
  const first = { nick: '甲', starCode: '', uid: '001' };
  const second = { nick: '乙', starCode: 'B', uid: '002' };
  for (const [client, store, encode] of [[h5Profile, web, JSON.stringify], [mpProfile, mini, structuredClone]]) {
    assert.deepEqual(client.readJournalProfile(), empty);
    const history = rows => store.set('pp_wiki_market_profiles', encode(rows));
    history([first]);
    assert.deepEqual(client.readJournalProfile(), first);
    client.saveMarketProfile({ ...first, nick: '改名' });
    assert.deepEqual(client.readJournalProfile(), { ...first, nick: '改名' });
    history([first, second]);
    assert.deepEqual(client.readJournalProfile(), empty);
    assert.ok(client.saveJournalProfile(first));
    assert.equal(client.readMarketProfile().nick, '改名');
    client.saveMarketProfile(second);
    assert.deepEqual(client.readJournalProfile(), first);
    history([second]);
    assert.ok(client.saveJournalProfile(empty));
    assert.deepEqual(client.readJournalProfile(), empty);
  }
});

test("下线分组从旧本地记录和 V3/V4/V5 文件与链接中移除，保留其余进度且不回写原记录", async t => {
  const { web, mini } = localStores(t);
  const retired = { codes: ["retired-item"] };
  const key = "pp_wiki_collected";
  const stored = { ...v5.collected, ...retired };
  web.set(key, JSON.stringify(stored));
  mini.set(key, stored);
  for (const client of [h5, mp]) {
    client.reloadJournal();
    assert.deepEqual(plain(client.journalSnapshot().collected), v5.collected);
    for (const [backup, packed, expected] of [[v3, packedV3, migrated], [oldV4, packedV4, migratedV4], [v5, webCodec.compactBackup(v5), migratedV5]]) {
      const raw = { ...backup, collected: { ...backup.collected, ...retired } };
      const groups = structuredClone(packed);
      groups[2].push(["codes", ["", "retired-item"]]);
      assert.deepEqual(await client.resolveShareInput(JSON.stringify(raw)), expected);
      assert.deepEqual(await client.resolveShareInput(zlibToken(JSON.stringify(groups))), expected);
    }
  }
  assert.equal(web.get(key), JSON.stringify(stored));
  assert.deepEqual(mini.get(key), stored);
  assert.throws(() => webCodec.parseBackup(JSON.stringify({ ...v5, collected: { unknown: [] } })), /备份格式有误/);
});

test('旧档合并保留较高星级，文件与分享一致', async t => {
  localStores(t);
  const collected = { creatures: ['1'], cooking: ['9'] };
  const current = { collected, creatureStars: { 1: 3 }, cookingStars: { 9: 4 } };
  for (const [version, fish, dish] of [[3, 3, 4], [4, 3, 4], [5, 3, 4]]) {
    const raw = { version, collected, creatureStars: { 1: 2 }, cookingStars: { 9: 0 } };
    const packed = version === 5 ? webCodec.compactBackup(raw) : [version, null, [['creatures','B'],['cooking','J']], [], {}];
    if (version === 4) packed.push(raw.creatureStars);
    for (const client of [h5, mp]) for (const input of [JSON.stringify(raw), zlibToken(JSON.stringify(packed))]) {
      const backup = await client.resolveShareInput(input);
      const merged = webCodec.mergeJournalBackup(current, backup);
      assert.deepEqual(merged.creatureStars, { 1: fish });
      assert.deepEqual(merged.cookingStars, { 9: dish });
      assert.deepEqual(backup.cookingStars, version === 5 ? { 9: 0 } : {});
      assert.deepEqual(backup.creatureStars, version === 3 ? {} : { 1: 2 });
    }
  }
});

test("V3/V4/V5 JSON 与压缩档迁移到 V6，Web 与 fflate 双向互通", async t => {
  localStores(t);
  const oldToken = zlibToken(JSON.stringify(packedV3));
  assert.deepEqual(await h5.resolveShareInput(JSON.stringify(v3)), migrated);
  assert.deepEqual(await mp.resolveShareInput(oldToken), migrated);
  assert.deepEqual(await webCodec.decodeBackup(oldToken), migrated);
  for (const client of [h5, mp]) {
    assert.deepEqual(await client.resolveShareInput(JSON.stringify(oldV4)), migratedV4);
    assert.deepEqual(await client.resolveShareInput(zlibToken(JSON.stringify(packedV4))), migratedV4);
    await assert.rejects(client.resolveShareInput(JSON.stringify({ ...v5, cookingStars: { 10: 5 } })), /备份格式有误/);
  }
  const web = await webCodec.encodeBackup(v5);
  const mini = miniCodec.encodeMiniBackup(v5);
  assert.deepEqual(miniCodec.decodeMiniBackup(web), migratedV5);
  assert.deepEqual(await webCodec.decodeBackup(mini), migratedV5);
  assert.deepEqual(await h5.resolveShareInput(webCodec.importLink(mini)), migratedV5);
  const fragmented = `${webCodec.IMPORT_ORIGIN}/?import=z#${web.slice(1)}`;
  assert.deepEqual(await mp.resolveShareInput(fragmented), migratedV5);
  assert.deepEqual(await h5.resolveShareInput(fragmented), migratedV5);
});

test("损坏内容、zlib 校验和、无效 UTF-8 和超过 16 MiB 解压上限", async t => {
  localStores(t);
  for (const client of [h5, mp]) {
    await assert.rejects(client.resolveShareInput("{破损"), /备份格式有误/);
    await assert.rejects(client.resolveShareInput("https://example.test/?import=zAAA"), /请输入有效/);
    await assert.rejects(client.resolveShareInput('{"version":4}'), /备份格式有误/);
  }
  const good = Buffer.from((await webCodec.encodeBackup(v5)).slice(1), "base64url");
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

test("双端直接标记星级、更新星级和取消标记，兼容没有星级的旧记录", t => {
  const { failOn } = localStores(t);
  for (const client of [h5, mp]) {
    client.restoreJournal(migrated);
    client.toggleCreatureStar(1, 1);
    client.toggleCookingStar(9, 1);
    assert.equal(client.isCollected("creatures", 1), false);
    assert.equal(client.isCollected("cooking", 9), false);

    for (const [kind, field, toggle, max] of [
      ["creatures", "creatureStars", client.toggleCreatureStar, 3],
      ["cooking", "cookingStars", client.toggleCookingStar, 4],
    ]) {
      failOn(field === "creatureStars" ? "pp_wiki_creature_stars" : "pp_wiki_cooking_stars");
      assert.throws(() => toggle(99, max));
      client.reloadJournal();
      assert.equal(client.isCollected(kind, 99), false);
      toggle(99, max);
      assert.equal(client.isCollected(kind, 99), true);
      assert.equal(client.state[field][99], max);
      toggle(99, 2);
      assert.equal(client.state[field][99], 2);
      toggle(99, 2);
      client.reloadJournal();
      assert.equal(client.isCollected(kind, 99), false);
      assert.equal(client.state[field][99], undefined);
    }
  }
});

test("生物焕彩双端保存，分享支持四星，导入不覆盖本机焕彩", t => {
  const { failOn } = localStores(t);
  for (const client of [h5, mp]) {
    client.restoreJournal(migrated);
    failOn('pp_wiki_creature_stars');
    assert.throws(() => client.toggleCreatureStar(99, 4));
    client.reloadJournal();
    assert.equal(client.creatureLevel(99), 0);
    assert.equal(client.state.radiantCreatures[99], undefined);
    client.toggleCreatureStar(99, 4);
    client.toggleCreatureStar(99, 4);
    client.reloadJournal();
    assert.equal(client.creatureLevel(99), 4);
    const snapshot = client.journalSnapshot();
    assert.equal(snapshot.creatureStars[99], 4);
    assert.equal(snapshot.collected.creatures.filter(id => id === '99').length, 1);
    assert.ok(!('radiantCreatures' in snapshot));
    assert.equal(webCodec.parseBackup(JSON.stringify(snapshot)).creatureStars[99], 4);
    client.restoreJournal(migrated);
    assert.equal(client.creatureLevel(99), 4);
    client.toggleCreatureStar(99, 3);
    assert.equal(client.creatureLevel(99), 3);
    client.toggleCreatureStar(99, 3);
    assert.equal(client.creatureLevel(99), 0);
  }
});

test('v6 双端名片、清单、焕彩往返和限定范围恢复', async t => {
  const { failOn } = localStores(t);
  const future = { ...v6, scope: [...v6.scope, 'future'], collected: { ...v6.collected, future: ['42'] } };
  assert.deepEqual(webCodec.parseBackup(JSON.stringify(future)), v6);
  assert.deepEqual(await webCodec.decodeBackup(miniCodec.encodeMiniBackup(future)), v6);
  const partial = { ...v6, scope: ['creatures', 'flowers'], mergeOnly: ['flowers'],
    collected: { creatures: ['1', '2'], flowers: ['8'] }, creatureStars: { 1: 4, 2: 1 }, cookingStars: {} };
  assert.deepEqual(await webCodec.decodeBackup(miniCodec.encodeMiniBackup(partial)), partial);
  assert.deepEqual(miniCodec.decodeMiniBackup(await webCodec.encodeBackup(partial)), partial);
  for (const [client, panel, market] of [[h5, h5Panel, h5Profile], [mp, mpPanel, mpProfile]]) {
    client.reloadJournal();
    assert.deepEqual(client.journalSnapshot('demo', { profile: v6.profile }).scope, []);
    client.restoreJournal({ ...v6, profile: undefined, craftBag: undefined, collected: { creatures: ['1', '2'], cooking: ['10'], flowers: ['7'], items: ['9'] }, creatureStars: { 1: 2, 2: 3 } });
    client.setCraftBagQty(1001, 8);
    assert.ok(!('profile' in client.journalSnapshot()));
    assert.ok(!('craftBag' in client.journalSnapshot()));
    const snapshot = client.journalSnapshot('demo', { profile: { ...v6.profile, secret: 'ignored' }, includeCraftBag: true });
    assert.deepEqual(snapshot.profile, v6.profile);
    assert.deepEqual(snapshot.craftBag, { 1001: 8 });
    await panel.previewInput(JSON.stringify(partial));
    assert.deepEqual(plain(panel.preview.value.changes), { up: 1, down: 0, radiantBefore: 0, radiantAfter: 1 });
    assert.equal(panel.importProfile.value, false);
    assert.equal(panel.importCraftBag.value, false);
    panel.importProfile.value = panel.importCraftBag.value = true;
    assert.equal(client.prepareJournalImport(partial, 'merge', { includeCraftBag: true }).craftBag[1001], 8);
    panel.mode.value = 'replace';
    assert.equal(panel.preview.value.changes.down, 1);
    failOn('pp_wiki_market_profile');
    panel.confirmImport();
    assert.match(panel.message.value, /无法写入手账/);
    client.reloadJournal();
    assert.equal(client.creatureLevel(1), 2);
    assert.equal(client.getCraftBagQty(1001), 8);
    panel.confirmImport();
    client.reloadJournal();
    assert.equal(client.creatureLevel(1), 4);
    assert.equal(client.state.creatureStars[1], 3);
    assert.equal(client.creatureLevel(2), 1);
    assert.deepEqual(plain(client.state.collected.flowers), ['7', '8']);
    assert.deepEqual(plain(client.state.collected.items), ['9']);
    assert.equal(client.state.cookingStars[10], 4);
    assert.deepEqual(market.readMarketProfile(), v6.profile);
    assert.equal(client.getCraftBagQty(1001), 2);
    client.toggleCreatureStar(1, 1);
    client.restoreJournal({ ...migrated, scope: Object.keys(webCodec.labels) });
    panel.mode.value = 'merge';
  }
  for (const bad of [{ profile: { ...v6.profile, uid: 123 } }, { profile: { ...v6.profile, token: 'x' } },
    { scope: ['flowers'] }, { mergeOnly: ['missing'] }, { craftBag: { 1: -1 } }, { creatureStars: { 1: 5 } },
    { version: 5, creatureStars: { 1: 4 } }]) assert.throws(() => webCodec.parseBackup(JSON.stringify({ ...v6, ...bad })));
});

test("双端文件和链接预览、取消、合并、覆盖与写入回滚", async t => {
  const dataVersion = "1799978";
  const { web, mini, failOn, uni } = localStores(t);
  uni.request = async ({ url }) => {
    assert.match(url, /\/data\/manifest\.json$/);
    return { statusCode: 200, data: { dataVersion } };
  };
  uni.chooseMessageFile = async () => ({ tempFiles: [{ size: 512, path: "backup.json" }] });
  uni.getFileSystemManager = () => ({ readFileSync: () => JSON.stringify(v5) });
  for (const [client, panel, storage] of [[h5, h5Panel, web], [mp, mpPanel, mini]]) {
    client.restoreJournal(migrated);
    client.toggleCookingStar(9, 2);
    client.setCraftBagQty(1001, 3);
    const before = [...storage];
    const snapshot = plain(client.journalSnapshot(dataVersion));
    assert.equal(snapshot.version, 6);
    assert.equal(snapshot.dataVersion, dataVersion);
    assert.ok(!("craftBag" in snapshot));
    if (panel.readFile) {
      panel.readFile({ target: { files: [{ size: 512, text: async () => JSON.stringify(v5) }] } });
      await new Promise(resolve => setImmediate(resolve));
    } else await panel.previewInput(JSON.stringify(v5));
    assert.deepEqual(plain(panel.pending.value), migratedV5);
    assert.deepEqual(plain(panel.preview.value.collections.find(row => row.label === webCodec.labels.creatures)),
      { label: "动物", current: 3, incoming: 4, added: 1, removed: 0 });
    assert.deepEqual([...storage], before);
    panel.cancelImport();
    assert.equal(panel.pending.value, undefined);
    assert.deepEqual([...storage], before);

    await panel.previewInput(webCodec.importLink(await webCodec.encodeBackup(v5)));
    failOn("pp_wiki_cooking_stars");
    panel.confirmImport();
    assert.match(panel.message.value, /无法写入手账/);
    assert.deepEqual([...storage], before);
    assert.deepEqual(plain(client.journalSnapshot(dataVersion)), snapshot);
    panel.confirmImport();
    assert.deepEqual(plain(client.state.collected.cooking), ["9", "10"]);
    assert.deepEqual(plain(client.state.cookingStars), { 9: 2, 10: 4 });

    panel.mode.value = "replace";
    await panel.previewInput(JSON.stringify(v5));
    panel.confirmImport();
    client.reloadJournal();
    assert.deepEqual(journalFields(plain(client.state)), journalFields(v5));
    assert.deepEqual(plain(client.state.craftBag), { 1001: 3 });
    panel.mode.value = "merge";
  }
  const profile = { nick: "脱敏谷民", starCode: "STAR", uid: "000123" };
  web.set("pp_wiki_market_profile", JSON.stringify(profile));
  assert.deepEqual(h5Profile.readMarketProfile(), profile);
  h5Profile.saveMarketProfile({ ...profile, uid: "456" });
  assert.equal(JSON.parse(web.get("pp_wiki_market_profile")).uid, "456");
  mpProfile.saveMarketProfile(profile);
  assert.deepEqual(mpProfile.readMarketProfile(), profile);
  for (const client of [h5Profile, mpProfile]) {
    const saved = { period: "2026-12-07-2", shops: [{ profile, items: [{ itemId: 101, name: "云麦", price: 42, updatedAt: 1 }] }] };
    client.savePersonalMarket("crops", saved);
    assert.deepEqual(client.readPersonalMarket("crops", saved.period), saved);
    assert.deepEqual(client.readPersonalMarket("crops", "2026-12-08-0").shops, []);
    for (const channel of ["crops", "shop"]) {
      const suffix = channel === "crops" ? "-0" : "";
      const current = { ...saved, period: "2026-12-08" + suffix };
      assert.equal(client.savePersonalMarket(channel, current), true);
      assert.equal(client.savePersonalMarket(channel, { period: "2026-12-07" + suffix, shops: [] }), false);
      assert.deepEqual(client.readPersonalMarket(channel, current.period), current);
    }
  }
});

const origin = "https://stage4.test";
const webHeaders = { origin, "cf-connecting-ip": "192.0.2.1" };
const miniHeaders = { "cf-connecting-ip": "192.0.2.1" };
const handlers = new Map([
  ["GET /api/market/consignments", consignments.onRequestGet],
  ["POST /api/market/consignments", consignments.onRequestPost],
  ["GET /api/market/crops", crops.onRequestGet], ["POST /api/market/crops", crops.onRequestPost],
  ["GET /api/market/shop", shop.onRequestGet], ["POST /api/market/shop", shop.onRequestPost],
  ["GET /api/market/state", stateHandler],
  ["GET /api/journal-share", share.onRequestGet], ["POST /api/journal-share", share.onRequestPost],
  ["GET /api/journal-backup", uidBackup.onRequestGet], ["POST /api/journal-backup", uidBackup.onRequestPost],
  ["POST /api/mp/session", sessionHandler],
]);
const lastProduct = { itemId: 226, name: "星海种子", icon: null, price: 30, tabs: ["种子 & 花卉"] };
const extraProducts = Array.from({ length: 23 }, (_, i) =>
  ({ itemId: 203 + i, name: `新品 ${i + 1}`, icon: null, price: 30, tabs: ["家具"] }));
const catalog = {
  version: 1, crops: { priceMin: 1, priceMax: 99, galaxies: [], crops: [
    { cropId: 101, name: "云麦", icon: null, galaxyId: null, priceMin: 10, priceMax: 90 },
    { cropId: 102, name: "星豆", icon: null, galaxyId: null, priceMin: 20, priceMax: 80 },
  ] },
  shop: { items: [
    { itemId: 201, name: "星灯", icon: null, price: 30, tabs: ["家具"] },
    { itemId: 202, name: "星椅", icon: null, price: 40, tabs: ["家具"] },
    ...extraProducts, lastProduct,
  ] },
};

function createD1Mock(t) {
  // 生产手账和市场共用 DB 绑定，按实际建表脚本验证两套查询及限流互不干扰。
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  for (const path of ['../functions/_lib/journal-share.sql', './market-d1.sql']) {
    sql.exec(readFileSync(new URL(path, import.meta.url), 'utf8'));
  }
  return {
    prepare(query) {
      const stmt = sql.prepare(query);
      return { bind(...args) {
        const run = () => ({results:stmt.all(...args), meta:{rows_read:0}, success:true});
        return { run, all:run, first(column) {
          const row = stmt.get(...args);
          return (column ? row?.[column] : row) ?? null;
        } };
      } };
    },
    batch(statements) {
      sql.exec('BEGIN');
      try {
        const rows = statements.map(stmt => stmt.run());
        sql.exec('COMMIT');
        return rows;
      } catch (error) { sql.exec('ROLLBACK'); throw error; }
    },
    get shares() { return new Set(sql.prepare('SELECT ref FROM journal_share_v1').all().map(r=>r.ref)); },
    get limits() { return new Set(sql.prepare('SELECT actor FROM journal_rate_limit_v1').all().map(r=>r.actor)); },
  };
}

function localMarket(t, { d1 = false } = {}) {
  resetCatalogCache();
  t.after(resetCatalogCache);
  const kv = new Map();
  const metadata = new Map();
  const links = new Map();
  const db = d1 ? createD1Mock(t) : undefined;
  let codeNumber = 0;
  function read(key, type) {
    if (!kv.has(key)) return null;
    return type === 'json' ? JSON.parse(kv.get(key)) : kv.get(key);
  }
  const env = {
    MARKET_DEV: '1', SLINK_ADMIN_TOKEN: 'mock-short-link-token',
    ...(db ? { DB: db } : {}),
    KV: {
      async get(key, type) {
        if (Array.isArray(key)) {
          assert.ok(key.length <= 100);
          return new Map(key.map(name => [name, read(name, type)]));
        }
        return read(key, type);
      },
      async put(key, value, options = {}) {
        kv.set(key, value);
        if (options.metadata !== undefined) assert.ok(Buffer.byteLength(JSON.stringify(options.metadata)) <= 1024);
        metadata.set(key, structuredClone(options.metadata));
      },
      async list({ prefix, limit = 1000, cursor = '0' }) {
        const names = [...kv.keys()].filter(key => key.startsWith(prefix)).sort();
        const next = Number(cursor) + limit;
        const keys = names.slice(Number(cursor), next).map(name => ({ name, metadata: structuredClone(metadata.get(name)) }));
        return { keys, cursor: String(next), list_complete: next >= names.length };
      },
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
        const body = JSON.parse(init.body);
        const { length, group, code: requestedCode } = body;
        const target = new URL(body.url).href;
        const code = requestedCode ?? "J" + String(++codeNumber).padStart(5, "0");
        if (requestedCode) assert.equal(group, "xbgd");
        else assert.equal(length, 6);
        const key = group ? `${group}/${code}` : code;
        if (links.has(key) && links.get(key) !== target) return new Response(null, { status: 409 });
        const reused = links.has(key);
        links.set(key, target);
        return Response.json({ code, group, url: target, reused }, { status: reused ? 200 : 201 });
      }
      assert.equal(init.method, "HEAD");
      const location = links.get(pathname.slice(1));
      return location ? new Response(null, { status: 302, headers: { location } }) : new Response(null, { status: 404 });
    } },
  };
  async function request(path, { method = "GET", body, headers } = {}) {
    const url = new URL(path, origin);
    assert.equal(url.origin, origin);
    const soldOut = method === "POST" && /^\/api\/market\/consignments\/([\w-]+)\/sold-out$/.exec(url.pathname);
    const handler = soldOut ? soldOutHandler : handlers.get(`${method} ${url.pathname}`);
    assert.ok(handler, url.pathname);
    const waits = [];
    const response = await handler({
      env, params: soldOut ? { id: soldOut[1] } : {}, waitUntil: promise => waits.push(promise),
      request: new Request(url, { method, headers, body: typeof body === "string" ? body : JSON.stringify(body) }),
    });
    await Promise.all(waits);
    return response;
  }
  return { request, env, kv, links, db };
}

async function seedCropQuotes(db) {
  const { period, resetAt } = cropPeriod();
  const updatedAt = Date.now() - 1;
  const source = {
    id: 'initial-snapshot', profile: { nick: '行情来源', uid: '300', starCode: '' }, period,
    createdAt: updatedAt, updatedAt, entries: [101, 102].map(cropId => ({ cropId, price: 30, updatedAt })),
  };
  await saveSnapshot(db, 'crops', period, Date.parse(resetAt), JSON.stringify({
    posts: [source], totals: { posts: 1, items: 2 },
  }));
  return source;
}

async function errorCode(promise, status, code) {
  const response = await promise;
  assert.equal(response.status, status);
  assert.equal((await response.json()).error.code, code);
}

test('首页和小程序不预热市场，H5 导航只加载目标频道目录', t => {
  for (const page of ['index', 'mutual']) {
    assert.doesNotMatch(readFileSync(new URL('pages/' + page + '/index.vue', app), 'utf8'),
      /market-warmup|loadMarketCatalog|consignmentCatalog|marketList\(|fetchShopPage\(|consignmentIndex\(/);
  }
  const calls = [];
  t.mock.method(globalThis, 'fetch', async url => { calls.push(url); return Response.json({}); });
  for (const tab of [null, 'shop', 'crops', 'consignments']) {
    webWarmup.warmMarketCatalog(tab);
    assert.deepEqual(calls.splice(0), [tab === 'consignments' ? '/data/consignmentCatalog' : '/data/market/catalog.json']);
  }
});

test('单次 KV 读取故障不影响其他频道，错误脱敏且可重试，读榜不消耗写入', async t => {
  const { env, request, kv } = localMarket(t);
  delete env.MARKET_DEV;
  const logs = [];
  t.mock.method(console, 'error', (...args) => logs.push(args));
  const first = Promise.withResolvers();
  const started = Promise.withResolvers();
  const get = env.KV.get;
  let attempts = 0;
  env.KV.get = async (key, type) => {
    if (typeof key === 'string' && key.startsWith('market:public:v1:crops:') && ++attempts === 1) {
      started.resolve();
      return first.promise;
    }
    return get(key, type);
  };
  const crop = request('/api/market/crops?fresh=1');
  await started.promise;
  const page = request('/api/market/shop?view=page&page=1&fresh=1');
  first.reject(new Error('KV GET failed test-private-value'));
  await errorCode(crop, 500, 'INTERNAL');
  assert.equal((await page).status, 200);
  assert.equal((await request('/api/market/crops?fresh=1')).status, 200);
  assert.equal(attempts, 2);
  assert.equal(kv.size, 0);
  assert.equal(logs.length, 1);
  assert.doesNotMatch(JSON.stringify(logs), /test-private-value/);
  assert.equal(logs[0][1].kind, 'kv');
});

test('并发商店请求只共享成功的目录，不复用失败的在途 ASSETS 请求', async t => {
  const { env, request } = localMarket(t);
  const first = Promise.withResolvers();
  const started = Promise.withResolvers();
  const logs = [];
  t.mock.method(console, 'error', (...args) => logs.push(args));
  let calls = 0;
  env.ASSETS.fetch = async () => {
    if (++calls > 1) return Response.json(catalog);
    started.resolve();
    return first.promise;
  };
  const read = () => request('/api/market/shop?view=page&page=1&fresh=1');
  const failed = read();
  await started.promise;
  const concurrent = read();
  first.reject(new Error('test-private-value'));
  await errorCode(failed, 503, 'CATALOG_UNAVAILABLE');
  assert.equal((await concurrent).status, 200);
  assert.equal((await read()).status, 200);
  assert.equal(calls, 2);
  assert.equal(logs.length, 1);
  assert.doesNotMatch(JSON.stringify(logs), /test-private-value/);
});

test('生产市场保留 D1、KV 绑定和专用同步路由，预览不连接生产存储', async () => {
  const config = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  const { production, preview } = JSON.parse(config.replace(/^\s*\/\/.*$/gm, '')).env;
  assert.equal(production.vars.MARKET_D1_REQUIRED, '1');
  assert.ok(production.d1_databases.some(db => db.binding === 'DB'));
  assert.ok(production.kv_namespaces.some(kv => kv.binding === 'KV'));
  assert.equal(preview.vars.PREVIEW_API_LOCKED, '1');
  assert.deepEqual(preview.d1_databases, []);
  assert.deepEqual(preview.kv_namespaces, []);
  const upload = await import('../functions/api/market/sync/[channel]/[period].ts');
  const status = await import('../functions/api/market/sync/status.ts');
  assert.equal(typeof upload.onRequestPut, 'function');
  assert.equal(typeof status.onRequestGet, 'function');
});

test('生产手账与市场按 IP 分开限流，超限不创建短链，换窗口恢复', async t => {
  const { env, request, links, db } = localMarket(t, { d1: true });
  delete env.MARKET_DEV;
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-07T08:00:10Z') });
  const backup = await webCodec.encodeBackup({ ...v6, profile: { nick: '', starCode: '', uid: '12345' } });
  const share = headers => request('/api/journal-backup', { method: 'POST', headers, body: backup });
  for (let i = 0; i < 20; ++i) assert.equal((await share(webHeaders)).status, 200);
  await errorCode(share(webHeaders), 429, 'RATE_LIMITED');
  assert.equal(links.size, 1);
  assert.equal(db.limits.size, 1);
  assert.equal((await share({ ...webHeaders, 'cf-connecting-ip': '192.0.2.2' })).status, 200);
  await seedCropQuotes(db);
  assert.equal((await request('/api/market/crops', { method: 'POST', headers: webHeaders,
    body: { profile: { uid: '12345' }, entries: [{ cropId: 101, price: 25 }] } })).status, 201);
  t.mock.timers.tick(RATE_LIMIT_WINDOW_MS);
  assert.equal((await share(webHeaders)).status, 200);
  assert.equal(links.size, 1);
});

test('手账分享缺少 D1 或限流写入失败时不创建短链，也不泄露原始错误', async t => {
  const { request, env, links } = localMarket(t);
  delete env.MARKET_DEV;
  const body = await webCodec.encodeBackup({ ...v6, profile: { nick: '', starCode: '', uid: '12345' } });
  const create = () => request('/api/journal-backup', { method: 'POST', headers: webHeaders, body });
  delete env.DB;
  await errorCode(create(), 503, 'NOT_CONFIGURED');
  const db = createD1Mock(t);
  env.DB = db;
  const logs = [];
  t.mock.method(console, 'error', (...args) => logs.push(args));
  t.mock.method(db, 'prepare', () => { throw new Error('D1 PUT failed test-private-value'); });
  const response = await create();
  assert.equal(response.status, 500);
  assert.doesNotMatch(await response.text(), /test-private-value/);
  assert.equal(logs[0][1].kind, 'other');
  assert.doesNotMatch(JSON.stringify(logs), /test-private-value/);
  assert.equal(links.size, 0);
});

test('按 UID 多端更新，保留网站独有进度、焕彩、合并分组、旧清单和同名数字旧码', async t => {
  const { request, links, db } = localMarket(t, { d1: true });
  const uid = v6.profile.uid;
  const post = async data => request('/api/journal-backup', { method: 'POST', headers: webHeaders, body: await webCodec.encodeBackup(data) });
  const load = async () => webCodec.decodeBackup((await (await request('/api/journal-backup?uid=' + uid)).json()).token);
  const old = await webCodec.encodeBackup(v5);
  links.set(uid, webCodec.importLink(old));
  await errorCode(request('/api/journal-backup?uid=' + uid), 404, 'BACKUP_NOT_FOUND');
  await errorCode(request('/api/journal-backup?code=' + uid), 400, 'INVALID_UID');
  await errorCode(request('/api/journal-backup?uid=1&uid=2'), 400, 'INVALID_UID');
  await errorCode(post(v5), 400, 'INVALID_BACKUP');
  const full = { ...v6, collected: { ...v6.collected, flowers: ['30'] } };
  assert.deepEqual(await (await post(full)).json(), { code: uid, link: webCodec.shortLink(uid) });
  const target = links.get(`xbgd/${uid}`);
  assert.match(webCodec.importValue(new URL(target)), webCodec.REF_PATTERN);
  const partial = { version: 6, profile: { uid, nick: '', starCode: '' }, scope: ['creatures', 'flowers'],
    mergeOnly: ['flowers'], collected: { creatures: ['2'], flowers: ['40'] }, creatureStars: { 2: 3 }, cookingStars: {} };
  assert.equal((await post(partial)).status, 200);
  assert.equal(links.get(`xbgd/${uid}`), target);
  assert.equal(db.shares.size, 1);
  const saved = await load();
  assert.deepEqual(saved.creatureStars, { 1: 4, 2: 3 });
  assert.deepEqual(saved.collected.flowers, ['30', '40']);
  assert.deepEqual(saved.collected.titles, v6.collected.titles);
  assert.deepEqual(saved.craftBag, v6.craftBag);
  assert.deepEqual(saved.profile, partial.profile);
  assert.equal((await post({ ...partial, scope: [], mergeOnly: [], collected: {}, creatureStars: {} })).status, 200);
  assert.deepEqual((await load()).collected, saved.collected);
  await errorCode(request('/api/journal-backup?uid=123'), 404, 'BACKUP_NOT_FOUND');
  assert.deepEqual(await (await request('/api/journal-share?code=' + uid)).json(), { token: old });
});

test('UID 上传遇到短链冲突、错误回执、并发写入或过期时不误报成功', async t => {
  const { request, env } = localMarket(t, { d1: true });
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-07T08:00:10Z') });
  const send = async nick => request('/api/journal-backup', { method: 'POST', headers: webHeaders,
    body: await webCodec.encodeBackup({ ...v6, profile: { ...v6.profile, nick } }) });
  const read = () => request('/api/journal-backup?uid=' + v6.profile.uid);
  const slink = env.SLINK.fetch;
  assert.equal((await send('旧档')).status, 200);
  env.SLINK.fetch = async () => new Response(null, { status: 409 });
  await errorCode(send('冲突'), 409, 'SHORT_CAPACITY');
  env.SLINK.fetch = async () => Response.json({ code: '123' });
  await errorCode(send('错误回执'), 502, 'SHORT_UNAVAILABLE');
  const nick = async () => (await webCodec.decodeBackup((await (await read()).json()).token)).profile.nick;
  assert.equal(await nick(), '旧档');
  env.SLINK.fetch = async (...args) => {
    env.SLINK.fetch = slink;
    assert.equal((await send('另一台设备')).status, 200);
    return slink(...args);
  };
  await errorCode(send('过时写入'), 409, 'BACKUP_CHANGED');
  assert.equal(await nick(), '另一台设备');
  t.mock.timers.tick(30 * 86400000);
  await errorCode(read(), 404, 'BACKUP_NOT_FOUND');
  assert.equal((await send('恢复')).status, 200);
  assert.equal(await nick(), '恢复');
});

test('D1-only 支持小备份、大备份和空库读取，忽略旧 KV ref', async t => {
  const { request, env, links, db } = localMarket(t, { d1: true });
  delete env.KV;
  const small = await webCodec.encodeBackup({ ...v6, profile: { nick: '', starCode: '', uid: '12345' } });
  const smallResponse = await request('/api/journal-share', { method: 'POST', headers: webHeaders, body: small });
  assert.equal(smallResponse.status, 200);

  const large = { ...v6, collected: { ...v5.collected, furniture: Array.from({ length: 350 }, (_, i) =>
    createHash('sha256').update(String(i)).digest('hex')) } };
  const largeBody = await webCodec.encodeBackup(large);
  const largeResponse = await request('/api/journal-share', { method: 'POST', headers: webHeaders, body: largeBody });
  assert.equal(largeResponse.status, 200);
  const largeCode = (await largeResponse.json()).code;
  const ref = webCodec.importValue(new URL(links.get(largeCode)));
  assert.match(ref, webCodec.REF_PATTERN);
  assert.equal(db.shares.size, 1);
  assert.deepEqual(await (await request('/api/journal-share?ref=' + encodeURIComponent(ref))).json(), { token: largeBody });

  const emptyRef = '@' + 'f'.repeat(32);
  await errorCode(request('/api/journal-share?ref=' + emptyRef), 404, 'BACKUP_NOT_FOUND');
  env.KV = { get: async () => largeBody };
  await errorCode(request('/api/journal-share?ref=' + emptyRef), 404, 'BACKUP_NOT_FOUND');
});

test("商店只回写本次更新的商品，换期失败清空旧榜并可重试", async t => {
  localStores(t);
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-07T21:59:59Z") });
  const board = createBoard("shop");
  board.catalog.value = catalog;
  const profile = { nick: "谷民", uid: "123", starCode: "" };
  const first = { itemId: 201, updatedAt: 1, likes: 0, reports: 0 };
  const post = { id: "shop1", period: "2026-12-07", profile, createdAt: 1, updatedAt: 2,
    items: [first, { ...first, itemId: 202, updatedAt: 2 }] };
  const page = { page: 1, pageSize: 2, matchedItems: 3, itemIds: [201, 202], posts: [post], totals: { posts: 1, items: 3 },
    period: post.period, now: new Date().toISOString(), resetAt: "2026-12-07T22:00:00Z" };
  t.mock.method(globalThis, "fetch", async () => Response.json(page));
  await board.refresh();
  assert.equal(board.groups.value.length, 2, board.error.value);
  assert.equal(board.hasMore.value, true);
  const previous = { ...post, updatedAt: 1, items: [first] };
  board.remember(previous);
  board.removeLocalShopItem(201);
  board.remember(previous);
  assert.deepEqual(board.personal.value.shops[0].items, []);
  board.remember(post);
  assert.deepEqual(board.personal.value.shops[0].items.map(i => i.itemId), [202]);
  board.remember({ ...post, updatedAt: 3, items: [{ ...first, updatedAt: 3 }] });
  assert.deepEqual(board.personal.value.shops[0].items.map(i => i.itemId), [202, 201]);
  t.mock.timers.tick(1000);
  fetch.mock.mockImplementation(async () => { throw new Error("offline"); });
  await board.tick();
  assert.ok(board.error.value);
  assert.equal(board.groups.value.length, 0);
  assert.equal(board.hasMore.value, false);
  fetch.mock.mockImplementation(async () => Response.json(page));
  await board.refresh();
  assert.ok(board.error.value);
  assert.equal(board.groups.value.length, 0);
  Object.assign(page, { now: new Date().toISOString(), period: "2026-12-08", resetAt: "2026-12-08T22:00:00Z",
    itemIds: [], posts: [], matchedItems: 0, totals: { posts: 0, items: 0 } });
  t.mock.timers.tick(30_000);
  await board.tick();
  assert.equal(board.error.value, "");
  assert.equal(board.period.value.period, page.period);
  board.remember(post);
  assert.deepEqual(board.personal.value, { period: page.period, shops: [] });
});

test('远程预览仅放行周期查询，禁止有写入副作用的请求，本地和生产继续调用原处理器', async () => {
  const config = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  const { preview, production } = config.env;
  assert.deepEqual(preview.kv_namespaces, []);
  for (const target of [config, production]) {
    assert.ok(target.kv_namespaces.some(binding => binding.binding === 'KV'));
  }
  const request = (target, method, path) => previewGuard({ env: target.vars ?? {},
    request: new Request('https://example.test/api/' + path, { method }), next: () => Response.json({ ok: true }) });
  for (const target of [config, production]) assert.equal(request(target, 'POST', 'market/shop').status, 200);
  assert.equal(request(preview, 'GET', 'market/state').status, 200);
  for (const [method, path] of [['GET', 'market/shop'], ['POST', 'market/state'], ['POST', 'journal-share'], ['POST', 'journal-backup'], ['GET', 'journal-backup'],
     ['POST', 'market/crops'], ['PATCH', 'market/consignments/1'], ['DELETE', 'market/consignments/1']]) {
    const response = request(preview, method, path);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error.code, 'PREVIEW_API_LOCKED');
  }
});

test('商店快照逐层校验帖子、身份和商品字段', () => {
  const profile = { nick: '谷民', starCode: '', uid: '123' };
  const item = { itemId: 201, updatedAt: 1 };
  const post = { id: 'shop1', period: '2026-12-07', createdAt: 1, updatedAt: 2, profile, items: [item] };
  const page = { page: 1, pageSize: 24, matchedItems: 1, itemIds: [201], posts: [post], totals: { posts: 1, items: 1 },
    period: post.period, now: '2026-12-07T04:30:00Z', resetAt: '2026-12-08T00:00:00Z' };
  assert.equal(isShopPage(page), true);
  for (const bad of [null, { ...post, period: 'old' }, { ...post, profile: null }, { ...post, items: [null] },
    ...Object.keys(post).map(key => ({ ...post, [key]: undefined })),
    ...Object.keys(profile).map(key => ({ ...post, profile: { ...profile, [key]: null } })),
    ...Object.keys({ ...item, inside: true }).map(key => ({ ...post, items: [{ ...item, [key]: -1 }] }))]) {
    assert.equal(isShopPage({ ...page, posts: [bad] }), false);
  }
});

test("H5 与小程序拒绝不符合分页格式的商店响应，重试后只淘汰损坏的快照", async t => {
  const { uni } = localStores(t);
  const valid = { page: 1, pageSize: 24, matchedItems: 0, itemIds: [], posts: [], totals: { posts: 0, items: 0 },
    period: "2026-12-07", now: "2026-12-07T04:30:00Z", resetAt: "2026-12-08T00:00:00Z" };
  let data = valid;
  t.mock.method(globalThis, "fetch", async () => Response.json(data));
  uni.request = async () => ({ statusCode: 200, data });
  const filters = { q: '坏页', reuse: true };
  for (data of [{ ...valid, itemIds: undefined }, { ...valid, posts: [{}] }, { ...valid, resetAt: 'invalid' },
    { ...valid, page: 0 }, { ...valid, pageSize: 0 }, { ...valid, matchedItems: -1 }, { ...valid, posts: [{ items: [null] }] }]) {
    for (const client of [h5Market, mpMarket]) {
      await assert.rejects(client.fetchShopPage(filters), { status: 502, code: 'INVALID_SHOP_PAGE' });
      assert.equal(client.peekShopPage(filters), undefined);
    }
  }
  for (const client of [h5Market, mpMarket]) {
    data = structuredClone(valid);
    const other = { ...filters, q: '保留' };
    await client.fetchShopPage(other);
    data = structuredClone(valid);
    const page = await client.fetchShopPage(filters);
    page.posts.push({ items: [null] });
    assert.equal(client.peekShopPage(filters), undefined);
    data = structuredClone(valid);
    (await client.fetchShopPage(filters)).pageSize = 0;
    data = structuredClone(valid);
    assert.equal((await client.fetchShopPage(filters)).pageSize, 24);
    assert.equal(client.peekShopPage(other).pageSize, 24);
  }
});

test("双端真实 Functions 联测，含报价冲突、周期、D1 快照、微信重登和 UID 手账", async t => {
  const { uni } = localStores(t);
  const { request, env, kv, links, db } = localMarket(t, { d1: true });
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
    if (path === '/data/manifest.json') return { statusCode: 200, data: { dataVersion: '1799978' } };
    const headers = { ...miniHeaders, ...header };
    if (rejectOnce && headers.Authorization) {
      rejectOnce = false;
      headers.Authorization = "Bearer mp.invalid";
    }
    const response = await request(path, { method, headers, body: data });
    const value = response.status === 204 ? undefined : await response.json();
    if (path === "/api/mp/session" && response.ok) loginTokens.push(value.token);
    return { statusCode: response.status, data: value };
  };
  t.mock.method(globalThis, "fetch", (path, { headers, ...options }) => request(path, { ...options, headers: { ...webHeaders, ...headers } }));
  const profile = { nick: "网页谷民", starCode: "WEB", uid: "100" };
  const mpProfile = { nick: "小程序谷民", starCode: "MINI", uid: "200" };
  const periods = await h5Market.marketState();
  const quote = { profile, period: periods.crop.period, entries: [{ cropId: 101, price: 42 }] };
  assert.deepEqual(await mpMarket.marketState(), periods);
  assert.equal(periods.crop.period, "2026-12-07-1");
  assert.equal(periods.shop.period, "2026-12-07");
  await errorCode(request("/api/market/crops", { body: quote, method: "POST", headers: miniHeaders }), 403, "FORBIDDEN_ORIGIN");
  await assert.rejects(h5Market.publishCrops(quote), { status: 409, code: "CROP_UNAVAILABLE" });
  const source = await seedCropQuotes(db);
  const { post } = await h5Market.publishCrops(quote);
  assert.deepEqual((await mpMarket.marketList("crops")).posts, [post, source]);
  assert.equal(loginCount, 0);
  rejectOnce = true;
  const miniQuote = { profile: mpProfile, period: periods.crop.period, entries: [{ cropId: 102, price: 29 }] };
  const miniPost = (await mpMarket.publishCrops(miniQuote)).post;
  assert.equal(loginCount, 2);
  assert.equal(loginTokens.length, 2);
  assert.ok((await h5Market.marketList("crops")).posts.some(row => row.id === miniPost.id && row.entries[0].price === 29));
  const shopPost = (await mpMarket.publishShop({ profile: mpProfile, items: [{ itemId: 201 }] })).post;
  const secondPost = (await mpMarket.publishShop({ profile: mpProfile, items: [{ itemId: 202, inside: true }] })).post;
  assert.equal(secondPost.id, shopPost.id);
  assert.deepEqual(secondPost.items.map(item => item.itemId), [202]);
  const initialShop = await h5Market.fetchShopPage();
  assert.deepEqual(initialShop.itemIds, [201, 202]);
  assert.deepEqual(initialShop.posts[0].items.map(item => item.itemId), [201, 202]);
  assert.deepEqual(initialShop.posts[0].profile, mpProfile);
  assert.equal(initialShop.posts[0].items.find(item => item.itemId === 202).inside, true);
  await h5Market.publishShop({ profile, items: [{ itemId: 201 }, ...extraProducts, lastProduct]
    .map(({ itemId }) => ({ itemId })) });
  const firstShopPage = await mpMarket.fetchShopPage();
  const secondShopPage = await h5Market.fetchShopPage({ page: firstShopPage.page + 1 });
  assert.equal(firstShopPage.page, 1);
  assert.equal(firstShopPage.itemIds.length, firstShopPage.pageSize);
  assert.equal(secondShopPage.page, 2);
  assert.equal(firstShopPage.matchedItems, 26);
  assert.equal(secondShopPage.matchedItems, 26);
  assert.deepEqual(secondShopPage.totals, { posts: 2, items: 26 });
  assert.deepEqual([...firstShopPage.itemIds, ...secondShopPage.itemIds], catalog.shop.items.map(({ itemId }) => itemId));
  for (const page of [firstShopPage, secondShopPage]) {
    assert.deepEqual(new Set(page.posts.flatMap(({ items }) => items.map(({ itemId }) => itemId))), new Set(page.itemIds));
  }
  const shelf = lastProduct.tabs[0];
  assert.deepEqual((await mpMarket.fetchShopPage({ shelf, q: "星海种子" })).itemIds, [lastProduct.itemId]);
  assert.deepEqual((await h5Market.fetchShopPage({ q: "XH ZZ" })).itemIds, [lastProduct.itemId]);
  assert.deepEqual((await h5Market.fetchShopPage({ q: "星海种子", page: 2 })).itemIds, [lastProduct.itemId]);
  assert.deepEqual((await h5Market.fetchShopPage({ shelf, q: "云麦" })).itemIds, []);
  assert.deepEqual((await mpMarket.fetchShopPage({ shelf, seed: lastProduct.itemId, q: "云麦" })).itemIds, [lastProduct.itemId]);
  for (const q of [mpProfile.starCode, mpProfile.nick, String(lastProduct.itemId), "#" + lastProduct.itemId]) {
    assert.deepEqual((await h5Market.fetchShopPage({ q })).itemIds, []);
  }
  kv.set('journal-backup:untouched', 'keep');
  const changes = await new D1Market(db).events(`market:player:v1:shop:${firstShopPage.period}:`);
  assert.equal(changes.size, 3);
  assert.ok([...changes.values()].some(change => Buffer.byteLength(JSON.stringify(change)) > 1024));
  const beforeRefresh = new Map(kv);
  assert.equal((await mpMarket.fetchShopPage({ fresh: true })).matchedItems, 26);
  assert.deepEqual(kv, beforeRefresh);
  t.mock.timers.tick(1);
  const conflict = { ...miniQuote, entries: [{ cropId: 102, price: 51 }] };
  await assert.rejects(mpMarket.publishCrops(conflict), { status: 409, code: "REPLACE_CONFIRM" });
  const price = async fresh => (await h5Market.marketList("crops", fresh)).posts.find(row => row.id === miniPost.id).entries[0].price;
  assert.equal(await price(true), 29);
  assert.equal((await mpMarket.publishCrops({ ...conflict, confirmReplace: true })).post.id, miniPost.id);
  assert.equal(await price(true), 51);

  const item = consignmentCatalog.find(item => item.category === "作物果实" && item.basePrice >= 2);
  const stars = item.stars[0] ?? null;
  const priceMin = getConsignmentPriceRange(item.basePrice, stars).min;
  const body = { period: periods.shop.period, profile: mpProfile, entries: [{
    itemId: item.id, quantityMin: 1, quantityMax: 1, priceMin, priceMax: priceMin, stars,
    size: null, sizeTag: null, shiny: false,
  }] };
  await errorCode(request("/api/market/consignments", { method: "POST", body, headers: miniHeaders }), 403, "FORBIDDEN_ORIGIN");
  const { listings } = await mpMarket.publishConsignments(body);
  assert.equal(listings[0].entry.xianyuPrice, null);
  assert.equal(listings[0].entry.xianyuUrl, null);
  const legacyEntry = { ...body.entries[0], xianyuPrice: 12, xianyuUrl: "https://m.tb.cn/h.legacy" };
  const legacy = await h5Market.publishConsignments({ ...body, profile: { ...profile, uid: "510" }, entries: [legacyEntry] });
  assert.deepEqual(legacy.listings[0].entry, legacyEntry);
  for (let i = 1; i < 5; i++) await h5Market.publishConsignments({ ...body, profile: { ...profile, uid: String(510 + i) } });
  const directory = await h5Market.consignmentIndex();
  assert.deepEqual(directory.groups, [{ itemId: item.id, sizeTag: null, shiny: false, count: 6 }]);
  const group = h5Market.consignmentGroupKey(directory.groups[0]);
  const firstPage = (await mpMarket.consignmentQuotes([group], directory.period)).groups[0];
  assert.deepEqual(directory.preview, [firstPage]);
  assert.equal(firstPage.listings.length, 5);
  assert.ok(firstPage.nextCursor);
  const nextPage = (await h5Market.consignmentQuotes([group], directory.period, firstPage.nextCursor)).groups[0];
  assert.equal(nextPage.listings.length, 1);
  assert.equal(nextPage.nextCursor, null);
  assert.equal(new Set([...firstPage.listings, ...nextPage.listings].map(row => row.id)).size, 6);
  await mpMarket.markConsignmentSoldOut(listings[0].id, directory.period);
  // 微信售罄后，H5 手动刷新应绕过自身尚未超时的首屏快照。
  assert.equal((await h5Market.consignmentIndex(true)).groups[0].count, 5);

  // 另一端发来的插件快照应能与玩家发布合并，手动刷新跳过客户端缓存。
  const snapshot = { posts: [{ ...post, id: 'snapshot', profile: { ...profile, uid: '300' },
    entries: [{ cropId: 101, price: 70, updatedAt: Date.now() }] }], totals: { posts: 1, items: 1 } };
  await saveSnapshot(db, 'crops', periods.crop.period, Date.parse(periods.crop.resetAt), JSON.stringify(snapshot));
  const refreshed = await mpMarket.marketList('crops', true);
  assert.equal(refreshed.posts.length, 3);
  assert.equal(refreshed.posts.find(row => row.id === 'snapshot').entries[0].price, 70);
  assert.equal(await price(false), 51);
  assert.equal(kv.get('journal-backup:untouched'), 'keep');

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

  const code = await mp.uploadJournalBackup(v6);
  assert.equal(code, v6.profile.uid);
  assert.deepEqual(await h5.resolveUidBackup(code), v6);
  assert.deepEqual(await h5.resolveShareInput(webCodec.shortLink(code)), v6);
  links.set(code, webCodec.importLink(await webCodec.encodeBackup(v5)));
  assert.deepEqual(await mp.resolveShareInput(`${webCodec.SHORT_ORIGIN}/${code}`), migratedV5);
  assert.deepEqual(await mp.resolveUidBackup(code), v6);
  mpPanel.profile.value = { ...v6.profile };
  await mpPanel.syncBackup();
  mpPanel.profile.value.uid = '000456';
  assert.equal(mpPanel.profile.value.nick, '');
  assert.equal(mpPanel.profile.value.starCode, '');
  const beforeSwitch = plain(mp.state);
  mpPanel.confirmImport();
  assert.deepEqual(plain(mp.state), beforeSwitch);
  mpPanel.profile.value = { ...v6.profile };
  await mpPanel.syncBackup();
  mpPanel.confirmImport();
  assert.equal(mp.state.cookingStars[10], 4);
  await assert.rejects(mp.resolveUidBackup('OldV3X'), /UID/);
  const large = { ...v6, collected: { ...v5.collected, furniture: Array.from({ length: 350 }, (_, i) =>
    createHash("sha256").update(String(i)).digest("hex")) } };
  const largeCode = await h5.uploadJournalBackup(large);
  const ref = webCodec.importValue(new URL(links.get(`xbgd/${largeCode}`)));
  assert.match(ref, webCodec.REF_PATTERN);
  assert.ok(db.shares.has(ref));
  assert.deepEqual(await mp.resolveUidBackup(largeCode), large);
  assert.deepEqual(await h5.resolveShareInput(ref), large);
  assert.deepEqual(await mp.resolveShareInput(webCodec.importLink(ref)), large);
  const longLink = webCodec.importLink(miniCodec.encodeMiniBackup(large));
  assert.match(longLink, /\?import=z#/);
  assert.deepEqual(await h5.resolveShareInput(longLink), large);

  // 插件快照与两端玩家记录共存。读取与换期都不改动原始快照。
  assert.deepEqual(await new D1Market(db).snapshot('crops', periods.crop.period), snapshot);
  t.mock.timers.setTime(Date.parse("2026-12-07T12:01:00Z"));
  assert.deepEqual((await h5Market.marketList("crops")).posts, []);
  await assert.rejects(mpMarket.publishCrops({ ...conflict, confirmReplace: true }), { status: 409, code: "PERIOD_CHANGED" });
  assert.equal((await mpMarket.marketState()).crop.period, "2026-12-07-2");
  const overnight = (await mpMarket.marketState()).crop;
  assert.equal(overnight.resetAt, "2026-12-07T22:00:00.000Z");
  t.mock.timers.setTime(Date.parse(overnight.resetAt));
  assert.equal((await mpMarket.marketState()).crop.period, "2026-12-08-0");
  const newShopPeriod = await mpMarket.fetchShopPage({ page: 2 });
  assert.notEqual(newShopPeriod.period, firstShopPage.period);
  assert.equal(newShopPeriod.page, 1);
  assert.deepEqual(newShopPeriod.itemIds, []);
  await assert.rejects(mpMarket.consignmentQuotes([group], directory.period), { status: 409, code: "PERIOD_CHANGED" });
});

test("微信会话限流按用户，浏览器 IP 限流和生产密钥检查保持有效", async t => {
  const { request, env, db } = localMarket(t, { d1: true });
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
  await seedCropQuotes(db);
  const body = { profile: { nick: "测试", starCode: "LOCAL", uid: "" }, entries: [{ cropId: 101, price: 21 }] };
  const write = headers => request("/api/market/crops", { method: "POST", headers, body });
  const auth = token => ({ ...miniHeaders, Authorization: "Bearer " + token });
  for (let i = 0; i < 20; i++) assert.equal((await write(auth(token))).status, 201);
  await errorCode(write({ ...auth(token), "cf-connecting-ip": "192.0.2.2" }), 429, "RATE_LIMITED");
  assert.equal((await write(auth(second))).status, 201);
  t.mock.timers.tick(RATE_LIMIT_WINDOW_MS);
  assert.equal((await write(auth(token))).status, 201);
  const backup = await webCodec.encodeBackup({ ...v6, profile: { nick: '', starCode: '', uid: '12345' } });
  const writeShare = headers => request("/api/journal-backup", { method: "POST", body: backup, headers });
  for (let i = 0; i < 20; i++) assert.equal((await writeShare(auth(token))).status, 200);
  await errorCode(writeShare(auth(token)), 429, "RATE_LIMITED");
  assert.equal((await writeShare(auth(second))).status, 200);

  assert.equal(db.limits.size, 2);
  t.mock.timers.tick(RATE_LIMIT_WINDOW_MS);
  assert.equal((await writeShare(auth(token))).status, 200);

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
