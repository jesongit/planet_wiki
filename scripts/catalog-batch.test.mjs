import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(new URL("../apps/uni/package.json", import.meta.url));
const vue = require("vue");
const ts = require("typescript");
const read = path => readFileSync(new URL(`../apps/uni/src/${path}`, import.meta.url), "utf8");
const records = count => Array.from({ length: count }, (_, id) => ({ id }));

// 使用应用的 Vue 响应系统，替换平台生命周期和时钟以确定性地检查每一批。
function runtime(weixin = true, browser = {}) {
  const timers = new Set();
  const hooks = {};
  const events = [];
  const scope = vue.effectScope();
  const modules = {
    vue: { ...vue, onActivated: fn => { hooks.show = fn; }, onDeactivated: fn => { hooks.hide = fn; } },
    "@dcloudio/uni-app": {
      onHide: fn => { hooks.hide = fn; }, onShow: fn => { hooks.show = fn; }, onUnload: fn => { hooks.unload = fn; },
    },
    "./performance": { recordPerf: (name, detail) => events.push({ name, detail }) },
  };
  const feedSource = read("shared/mobile-feed.ts").replace(/\/\/ #ifdef (MP-WEIXIN|H5)([\s\S]*?)\/\/ #endif/g,
    (_, platform, body) => (platform === "MP-WEIXIN") === weixin ? body : "");
  modules["@dcloudio/uni-app"].onReachBottom = fn => { hooks.bottom = fn; };
  const feed = modules["./mobile-feed"] = {};
  new Function("require", "exports", "window", "document", "ResizeObserver", ts.transpileModule(feedSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText)(key => modules[key], feed, browser.window, browser.document, browser.ResizeObserver);
  const source = read("shared/catalog-batch.ts").replace(/\/\/ #(ifdef|ifndef) MP-WEIXIN([\s\S]*?)\/\/ #endif/g,
    (_, directive, body) => (directive === "ifdef") === weixin ? body : "");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const api = {};
  new Function("require", "exports", "setTimeout", "clearTimeout", outputText)(key => modules[key], api,
    fn => { timers.add(fn); return fn; }, fn => timers.delete(fn));
  return { api, scope, hooks, timers, events };
}

function setup(weixin = true) {
  const { api, scope, hooks, timers, events } = runtime(weixin);
  const sourceRows = vue.shallowRef([]);
  const page = vue.ref(1);
  const query = vue.ref("");
  const batch = scope.run(() => api.useCatalogBatch("test", () => sourceRows.value, [page, query]));
  function step() {
    assert.equal(timers.size, 1);
    const [fn] = timers;
    timers.delete(fn);
    fn();
    return batch.rendered.value.length;
  }
  return { ...batch, sourceRows, query, page, scope, hooks, timers, events, step };
}

test("微信每批 12 条，锚点等到完整页面，指标只含列表类型和数量", async () => {
  const b = setup();
  b.query.value = "不能进入日志";
  b.sourceRows.value = records(48);
  let anchor;
  b.afterRender(() => { anchor = b.rendered.value.at(-1).id; });
  await vue.nextTick();
  assert.equal(b.rendered.value.length, 12);
  assert.equal(b.step(), 24);
  assert.equal(b.step(), 36);
  assert.equal(anchor, undefined);
  assert.equal(b.step(), 48);
  assert.equal(anchor, 47);
  assert.equal(b.timers.size, 0);
  assert.deepEqual(b.events, [
    { name: "catalog:first", detail: { kind: "test", count: 12, total: 48, batches: 1 } },
    { name: "catalog:complete", detail: { kind: "test", count: 48, total: 48, batches: 4 } },
  ]);
  b.scope.stop();
});

test("等长翻页和筛选重启分批，收藏变化保留已显示的行，短页不等定时器", async () => {
  const b = setup();
  b.sourceRows.value = records(48);
  await vue.nextTick();
  b.step();
  b.afterRender(() => assert.fail("旧页面锚点不应执行"));
  b.page.value++;
  b.sourceRows.value = records(48).reverse();
  await vue.nextTick();
  assert.equal(b.rendered.value[0].id, 47);
  assert.equal(b.rendered.value.length, 12);
  assert.equal(b.step(), 24);
  b.sourceRows.value = b.sourceRows.value.slice(1);
  await vue.nextTick();
  assert.equal(b.rendered.value.length, 24);
  assert.equal(b.rendered.value[0].id, 46);
  b.query.value = "筛选";
  await vue.nextTick();
  assert.equal(b.rendered.value.length, 12);
  b.sourceRows.value = records(7);
  b.page.value++;
  await vue.nextTick();
  assert.equal(b.rendered.value.length, 7);
  assert.equal(b.timers.size, 0);
  assert.deepEqual(b.events.slice(-2).map(event => event.detail.count), [7, 7]);
  b.scope.stop();
});

test("隐藏时暂停，恢复后补完全部模式，卸载和作用域释放均清理定时器", async () => {
  for (const end of [b => b.hooks.unload(), b => b.scope.stop()]) {
    const b = setup();
    b.sourceRows.value = records(53);
    await vue.nextTick();
    assert.equal(b.step(), 24);
    b.hooks.hide();
    assert.equal(b.timers.size, 0);
    b.hooks.show();
    assert.deepEqual([b.step(), b.step(), b.step()], [36, 48, 53]);
    assert.equal(b.events.at(-1).detail.batches, 5);
    b.page.value++;
    await vue.nextTick();
    assert.equal(b.timers.size, 1);
    end(b);
    assert.equal(b.timers.size, 0);
    b.scope.stop();
  }
});

test("成就页按完整分组统计，定位第二页末尾，收藏减少时回到有效页", async () => {
  const { api, scope, timers } = runtime();
  const list = records(70).map(({ id }) => ({
    id, categoryKnown: true, major: id < 60 ? "A" : "B", minor: "a", tiers: [{ tier: 1 }],
  }));
  const marked = vue.reactive(new Set(list.slice(0, 49).map(({ id }) => `${id}-1`)));
  let load, target, share, timeline;
  const modules = {
    vue,
    "@dcloudio/uni-app": {
      onLoad: fn => { load = fn; },
      onShareAppMessage: fn => { share = fn; },
      onShareTimeline: fn => { timeline = fn; },
    },
    "../../shared/weixin-share": await import("../apps/uni/src/shared/weixin-share.ts"),
    "../../shared/catalog-batch": api,
    "../../../../../src/lib/catalog-page": { catalogPageSize: 48 },
    "../../shared/assets": { asset: path => path },
    "../../shared/data": { loadVersionedData: async () => list },
    "../../shared/routes": { pageOptions: options => options },
    "../../shared/search": { searchTerms: () => [], matchesTerms: () => true },
    "../../shared/filters": { facetMatches: (key, value) => !key || key === value },
    "../../shared/journal": { isCollected: (_, key) => marked.has(key) },
    "../../shared/links": { scrollToAnchor: id => { target = id; } },
  };
  const script = require("vue/compiler-sfc").parse(read("pages/achievements/index.vue")).descriptor.scriptSetup.content;
  const { outputText } = ts.transpileModule(script + "\nexport { pageGroups, progress, page, filters };", {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const page = {};
  scope.run(() => new Function("require", "exports", outputText)(key => modules[key], page));
  load({ anchor: "achievement-69" });
  assert.equal(share().path, "/pages/achievements/index");
  assert.equal(timeline().query, "");
  await Promise.resolve();
  await vue.nextTick();
  assert.equal(page.page.value, 2);
  assert.equal(page.pageGroups.value[0].count, 60);
  assert.equal(page.pageGroups.value[0].minors[0].count, 60);
  assert.equal(page.pageGroups.value[0].minors[0].rows.length, 12);
  assert.equal(target, undefined);
  const [timer] = timers;
  timers.delete(timer);
  timer();
  assert.equal(target, "achievement-69");
  assert.equal(page.pageGroups.value[1].minors[0].rows.at(-1).id, 69);
  page.filters.value = { collect: "done" };
  page.page.value = 2;
  await vue.nextTick();
  assert.equal(page.pageGroups.value[0].minors[0].rows.length, 1);
  marked.delete("48-1");
  await vue.nextTick();
  assert.equal(page.page.value, 1);
  assert.deepEqual(page.progress.value, { marked: 48, total: 70 });
  assert.equal(page.pageGroups.value[0].count, 48);
  scope.stop();
});

test("微信从分页链接起连续加载，重复触底、返回、筛选及远处定位都只处理必要批次", async t => {
  const { api, scope, hooks, timers } = runtime();
  t.after(() => scope.stop());
  const rows = vue.shallowRef(records(1100));
  const page = vue.ref(2);
  const query = vue.ref("");
  const feed = scope.run(() => api.useCatalogFeed("catalog", rows, page, 48, [query]));
  const ids = () => feed.rendered.value.map(row => row.id);
  assert.deepEqual(ids(), records(12).map(row => row.id + 48));
  for (let n = 2; n <= 5; n++) {
    hooks.bottom();
    hooks.bottom();
    await vue.nextTick();
    assert.equal(timers.size, 1);
    const [fn] = timers;
    timers.delete(fn);
    fn();
    assert.equal(ids().length, n * 12);
    assert.equal(timers.size, 0);
  }
  hooks.hide();
  hooks.show();
  assert.deepEqual(ids(), records(60).map(row => row.id + 48));
  page.value = "all";
  feed.locate(1099);
  await vue.nextTick();
  assert.equal(ids().at(-1), 1099);
  assert.ok(ids().length <= 12);
  hooks.bottom();
  await vue.nextTick();
  assert.equal(timers.size, 0);
  query.value = "重新筛选";
  await vue.nextTick();
  assert.deepEqual(ids(), records(12).map(row => row.id));
});

test("手机 H5 合并近底滚动并监听内容高度，切换到桌面恢复页码和全部模式", t => {
  const events = {};
  const width = { matches: true };
  const root = { scrollHeight: 2000, scrollTop: 0 };
  let frame, observer;
  const browser = {
    window: {
      innerHeight: 700, matchMedia: () => width,
      requestAnimationFrame(fn) { assert.equal(frame, undefined); frame = fn; return 1; },
      cancelAnimationFrame() { frame = undefined; },
      addEventListener(name, fn) { events[name] = fn; },
      removeEventListener(name) { delete events[name]; },
    },
    document: { scrollingElement: root },
    ResizeObserver: class {
      constructor(fn) { observer = fn; }
      observe() {}
      disconnect() { observer = undefined; }
    },
  };
  function flush() { const fn = frame; frame = undefined; fn(); }
  const { api, scope, hooks } = runtime(false, browser);
  t.after(() => scope.stop());
  const page = vue.ref(2);
  const rows = vue.shallowRef(records(151));
  const feed = scope.run(() => api.useCatalogFeed("catalog", rows, page, 48, []));
  flush();
  assert.equal(feed.rendered.value[0].id, 48);
  assert.equal(feed.rendered.value.length, 12);
  root.scrollTop = 1100;
  events.scroll(); events.scroll(); flush();
  events.scroll(); flush();
  assert.equal(feed.rendered.value.length, 24);
  hooks.hide();
  root.scrollHeight += 10;
  observer();
  assert.equal(frame, undefined);
  hooks.show(); flush();
  assert.equal(feed.rendered.value.length, 36);
  root.scrollHeight += 10;
  observer(); flush();
  assert.equal(feed.rendered.value.length, 48);
  width.matches = false;
  events.resize();
  assert.equal(feed.mobile.value, false);
  assert.deepEqual(feed.rendered.value, rows.value.slice(48, 96));
  page.value = "all";
  assert.equal(feed.rendered.value, rows.value);
  width.matches = true;
  events.resize();
  assert.equal(feed.rendered.value.length, 12);
  scope.stop();
  assert.deepEqual(events, {});
  assert.equal(observer, undefined);
  assert.equal(frame, undefined);
});

test("H5 沿用完整列表、原有锚点时机，不注册微信计时和指标", () => {
  const b = setup(false);
  b.sourceRows.value = records(88);
  assert.equal(b.rendered.value, b.sourceRows.value);
  let called = false;
  b.afterRender(() => { called = true; });
  assert.equal(called, true);
  assert.deepEqual(b.hooks, {});
  assert.equal(b.timers.size, 0);
  assert.deepEqual(b.events, []);
  b.scope.stop();
});
