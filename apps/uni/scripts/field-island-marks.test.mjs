import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { setImmediate } from 'node:timers/promises';
import { computed, ref, watch, reactive } from 'vue';
import '../../../scripts/build-wiki-data.mjs';
const { buildVersionedModel } = await import('../../../scripts/wiki-data-model.mjs');

const load = key => JSON.parse(readFileSync(new URL(`../../../public/data/${key}.json`, import.meta.url)));
const model = buildVersionedModel(load('starsea-map'));
const travel = model.starseaTravel;
const hooks = registerHooks({ resolve(name, context, next) {
  if (context.parentURL?.includes('/apps/uni/src/shared/')) {
    const stub = source => ({ shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(source)}` });
    if (name === './market-api.ts') return stub('export const journalShareValue=null,postJournalShare=null');
    if (name === './http') return stub('export const fetchJson=path=>globalThis.islandFetch(path)');
    if (name === './data-cache' || name === './performance') return next(name + '.ts', context);
  }
  return next(name, context);
} });
const { islandMark, islandItemState, toggleIslandMark, chooseIslandStar } = await import('../src/shared/starsea.ts');
const src = path => readFileSync(new URL(`../src/${path}.vue`, import.meta.url), 'utf8');
const journal = await import('../src/shared/journal.ts');
const storage = new Map();
globalThis.window = { localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) } };
globalThis.uni = {
  getStorageSync: key => storage.has(key) ? JSON.parse(storage.get(key)) : '',
  setStorageSync: (key, value) => storage.set(key, JSON.stringify(value)),
  base64ToArrayBuffer: data => Uint8Array.from(Buffer.from(data, 'base64')).buffer,
};
test.after(() => { hooks.deregister(); delete globalThis.window; delete globalThis.uni; delete globalThis.__WIKI_STARTER__; delete globalThis.islandFetch; });
const groups = ['creatures', 'plants', 'flowers', 'other', 'abundanceChest'];
const all = travel.islands.flatMap(row => groups.flatMap(group => row.resources[group] ?? []));
const byId = id => all.find(x => x.id === id);

test('逐岛对齐原图鉴主键、别名和宝箱数量，排除参考图和无收藏入口的奖励', async () => {
  const guide = load('field/islets');
  const raw = load('starsea-travel');
  const variants = model.gardening.crops.flatMap(crop => crop.variants);
  const counts = {}, references = [];
  for (const { id, resources } of travel.islands) {
    const config = guide.islands.find(row => row.id === id);
    const source = raw.find(row => row.id === id);
    for (const group of groups) for (const item of resources[group] ?? []) {
      const same = row => row.id === item.id && row.name === item.name;
      const original = source[group].find(same);
      assert.equal(item.quantity, original.quantity);
      assert.equal(item.href, original.href);
      const mark = islandMark(item);
      let expected;
      if (group === 'abundanceChest') {
        if (model['design-cards'].some(same)) expected = { kind: 'design-cards', id: item.id };
      } else if (group === 'creatures') {
        assert.ok(config.creatures.some(same) && model.creatures.some(same));
        expected = { kind: 'creatures', id: item.id };
      } else if (!config.resources.some(same)) {
        assert.ok(item.referenceOnly);
        references.push([id, item.id]);
      } else {
        const flower = model.gardening.flowers.find(f => f.materialId === item.id && f.materialName === item.name);
        const fruit = variants.find(f => f.fruitId === item.id && f.fruitName === item.name);
        if (flower || fruit) expected = { kind: flower ? 'flowers' : 'crop-variants', id: (flower ?? fruit).plantId, alias: { kind: 'codex', id: item.id } };
        else {
          const entry = model.gardening.gathering.find(same);
          expected = { kind: entry.inCodex ? 'codex' : 'gathering', id: item.id, alias: { kind: entry.inCodex ? 'gathering' : 'codex', id: item.id } };
        }
      }
      assert.deepEqual(mark, expected);
      if (mark && item.id !== 42015) assert.ok(item.icon);
      if (!mark) await toggleIslandMark(item);
      const kind = mark?.kind ?? 'readonly';
      counts[kind] = (counts[kind] ?? 0) + 1;
    }
  }
  assert.deepEqual(references.sort((a,b) => a[0] - b[0]), [[21,30226],[47,50357],[87,30231],[125,120164],[129,50363]]);
  assert.equal(travel.seeds.filter(s => s.referenceOnly).length, 5);
  assert.deepEqual(counts, { creatures: 610, flowers: 90, 'crop-variants': 10, gathering: 3, codex: 31, 'design-cards': 10, readonly: 37 });
  assert.equal(storage.size, 0);
  assert.equal(islandMark({ ...byId(120166), referenceOnly: true }), undefined);
  assert.equal(islandMark({ id: 120164, name: '大蒜种子', href: '/gardening/crops/#fruit-120166' }), undefined);
});

test('生物跨岛选星、重复取消和焕彩降级，确认期间切岛或星级变动不误删', async () => {
  const [a, b] = all.filter(x => x.id === 41011);
  const level = computed(() => journal.creatureLevel(b.id));
  for (const n of [1, 2, 3, 4]) {
    await chooseIslandStar(a, n);
    assert.equal(level.value, n);
    const snapshot = journal.journalSnapshot();
    assert.equal(snapshot.version, 6);
    assert.equal(snapshot.creatureStars[a.id], n);
    toggleIslandMark(b);
    await chooseIslandStar({ ...a, referenceOnly: true }, 2);
    assert.deepEqual(journal.journalSnapshot(), snapshot);
    if (n === 4) {
      await chooseIslandStar(b, 4);
      journal.reloadJournal();
      assert.equal(level.value, 4);
      assert.equal(journal.state.creatureStars[a.id], 3);
      assert.equal(journal.state.radiantCreatures[a.id], 4);
    }
    const target = n === 4 ? 3 : n;
    if (n > 1) {
      uni.showModal = async ({ content }) => { assert.ok(content.includes(a.name)); return { confirm: false }; };
      await chooseIslandStar(b, target);
      uni.showModal = async () => ({ confirm: true });
      await chooseIslandStar(b, target, () => false);
      assert.deepEqual(journal.journalSnapshot(), snapshot);
    }
    await chooseIslandStar(b, target);
    journal.reloadJournal();
    assert.equal(level.value, n === 4 ? 3 : 0);
    assert.equal(journal.state.radiantCreatures[a.id], undefined);
    if (n === 4) await chooseIslandStar(a, 3);
    assert.equal(journal.state.creatureStars[a.id], undefined);
    assert.equal(islandItemState(a).checked, false);
  }
  journal.toggleCreatureStar(a.id, 2);
  uni.showModal = async () => { journal.toggleCreatureStar(a.id, 3); return { confirm: true }; };
  await chooseIslandStar(b, 2);
  assert.equal(level.value, 3);
  journal.toggleCreatureStar(a.id, 3);
});

test('实际星级组件长按 3 秒才设焕彩，抬手、滑动、中断、切岛和隐藏页面均撤销计时', async () => {
  const code = parse(src('components/IslandCreatureStars')).descriptor.scriptSetup.content
    .replace(/^import .*$/gm, '').replace(/\/\/ #ifdef H5[\s\S]*?\/\/ #endif/g, '');
  const props = reactive({ item: byId(41011) });
  let timer, hide, unmount, toasts = 0;
  uni.showToast = ({ title }) => { assert.equal(title, '已标记焕彩'); toasts++; };
  const bindings = { computed, ref, watch, creatureLevel: journal.creatureLevel, chooseIslandStar,
    defineProps: () => props, defineOptions() {}, onHide: f => { hide = f; }, onBeforeUnmount: f => { unmount = f; },
    setTimeout: (fn, ms) => { assert.equal(ms, 3000); return timer = fn; }, clearTimeout: () => { timer = undefined; } };
  const actions = new Function(...Object.keys(bindings), stripTypeScriptTypes(code) + '\nreturn {touchStart,touchCancel,choose,label}')(...Object.values(bindings));
  const begin = () => actions.touchStart({ touches: [{}] });
  for (const stop of [actions.touchCancel, hide, unmount, () => actions.touchStart({ touches: [{}, {}] }), () => { props.item = byId(41001); }]) {
    begin(); assert.ok(timer); stop(); assert.equal(timer, undefined);
  }
  begin(); await actions.choose(1); assert.equal(timer, undefined);
  assert.equal(journal.creatureLevel(props.item.id), 1);
  begin(); await timer(); assert.equal(journal.creatureLevel(props.item.id), 4);
  assert.match(actions.label(2), /已焕彩，改为普通 2 星/);
  begin(); assert.equal(timer, undefined); assert.equal(toasts, 1);
  uni.showModal = async () => ({ confirm: true });
  await actions.choose(1); assert.equal(journal.creatureLevel(props.item.id), 1);
  await actions.choose(1); assert.equal(journal.creatureLevel(props.item.id), 0);
});

test('图鉴和星海双向同步，取消清除双键，同名贝壳互不影响', async () => {
  for (const id of [50207,120008,30128,42015,111757]) {
    const item = byId(id);
    const { kind, id: main, alias } = islandMark(item);
    const state = computed(() => islandItemState(item));
    await toggleIslandMark(item);
    assert.ok(journal.isCollected(kind, main));
    if (id === 42015) assert.equal(islandItemState(byId(42016)).checked, false);
    journal.toggleCollected(kind, main, alias);
    assert.equal(state.value.checked, false);
    if (alias) {
      journal.toggleCollected(alias.kind, alias.id);
      assert.ok(state.value.checked);
      journal.toggleCollected(kind, main);
      await toggleIslandMark(item);
      journal.reloadJournal();
      assert.equal(journal.isCollected(alias.kind, alias.id), false);
      assert.equal(journal.isCollected(kind, main), false);
    }
  }
});

const compress = x => deflateRawSync(JSON.stringify(x), { level: 9 }).toString('base64');
test('主包旅行数据压缩增量小于 2 KiB，三个入口去掉物品跳转并保留地图和列表导航', () => {
  const before = structuredClone(travel);
  for (const { resources } of before.islands) for (const key of groups) for (const row of resources[key] ?? []) {
    delete row.markKind; delete row.plantId;
    if (key === 'abundanceChest') delete row.icon;
  }
  for (const seed of before.seeds) { delete seed.referenceOnly; if (seed.source === '丰饶宝箱') delete seed.icon; }
  const delta = compress(travel).length - compress(before).length;
  console.log(`星海标记和宝箱图标主包压缩增量 ${delta} B`);
  assert.ok(delta < 2048);
  const pages = ['pages/starsea-travel/index','pages/starsea-travel/islands','pages/field/islets'];
  for (const name of [...pages, 'components/IslandResourceTags', 'components/IslandCreatureStars']) {
    const source = src(name);
    assert.doesNotMatch(source, /↗|查看图鉴|seed\.href|creatureDetailUrl|pages\/creatures\//);
    if (name === 'pages/starsea-travel/islands') {
      assert.doesNotMatch(source, /IslandResourceTags|IslandCreatureStars|islandStarHint|toggleIslandMark/);
      assert.match(source, /travel-resources[\s\S]*item.specialty[\s\S]*islandResourceColors\[group\]/);
    } else if (pages.includes(name)) {
      assert.match(source, /<IslandResourceTags /);
      assert.match(source, /{{ islandStarHint }}/);
    } else assert.doesNotMatch(source, /WikiLink|:href=|navigateTo|pages\//);
    const { descriptor, errors } = parse(source, { filename: name });
    assert.deepEqual(errors, []);
    const { bindings } = compileScript(descriptor, { id: name });
    assert.deepEqual(compileTemplate({ id: name, filename: name, source: descriptor.template.content,
      compilerOptions: { bindingMetadata: bindings } }).errors, []);
  }
  assert.match(src(pages[0]), /:href="starseaListPath"/);
  assert.match(src(pages[1]), /:href="starseaMapPath"[\s\S]*starseaListPath \+ '#island-' \+ seed.islandId[\s\S]*\/guides\/islets\/\?id=/);
  assert.match(src(pages[2]), /starseaIslandHref\(island.id\)/);
  assert.match(src('components/IslandResourceTags'), /<IslandCreatureStars [\s\S]*@click.stop="toggleIslandMark\(item\)"/);
  const animal = src('components/IslandCreatureStars');
  assert.match(animal, /@touchstart="touchStart" @touchmove="touchCancel" @touchend="touchCancel" @touchcancel="touchCancel"/);
  assert.match(animal, /CREATURE_STAR_LEVELS"[\s\S]*@click.stop="choose\(level\)"/);
  const fallback = readFileSync(new URL('../../../src/components/IslandResourceTags.astro', import.meta.url), 'utf8');
  assert.doesNotMatch(fallback, /href|<a\b/);
  assert.match(fallback, /\{name\}.*quantity/);
});

test('星海和礼包的未选圆圈继承日夜文字色，选中绿勾有独立描边', () => {
  for (const name of ['IslandResourceTags', 'SupplementalCatalog']) {
    const component = readFileSync(new URL(`../src/components/${name}.vue`, import.meta.url), 'utf8');
    const styles = component.split('<style scoped>')[1];
    assert.doesNotMatch(styles, /var\(--ink-3\)/);
    assert.match(styles, /^\.reward-check\s*\{[^}]*border-radius:\s*50%;[^}]*border:\s*1px solid currentColor;/m);
    assert.match(styles, /\.reward-selected \.reward-check\s*\{[^}]*background: #267851; border-color: #267851; color: white;/);
    assert.match(styles, /\.(?:travel-pill|reward-choice)\s*\{[^}]*color: var\(--ink-2\)/);
  }
  const css = readFileSync(new URL('../../../src/styles/global.css', import.meta.url), 'utf8');
  const colors = token => [...css.matchAll(new RegExp(`--${token}:\\s*#([0-9a-f]{6});`, 'gi'))].map(match => match[1]);
  const luminance = hex => hex.match(/../g).map(pair => parseInt(pair, 16) / 255)
    .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)
    .reduce((sum, c, index) => sum + c * [.2126, .7152, .0722][index], 0);
  const inks = colors('ink-2'), papers = colors('paper-soft');
  assert.ok(inks.length >= 2 && papers.length === inks.length);
  for (const [i, ink] of inks.entries()) {
    const a = luminance(ink), b = luminance(papers[i]);
    assert.ok((Math.max(a, b) + .05) / (Math.min(a, b) + .05) >= 3);
  }
});

test('微信无专题旧站整份读取内置星海表，新清单仍选在线版本', async () => {
  const manifest = hash => ({ hash, dataVersion: '1', basePath: '/data/v/' + hash, schemaVersion: 1,
    files: { home: 'home.json', starseaTravel: 'travel.json', furnitureChunks: [], appearanceChunks: [] } });
  const packaged = manifest('aaaaabbbbb');
  packaged.files.fieldSeason = 'field/season.json';
  globalThis.__WIKI_STARTER__ = { manifest: packaged, compatible: [], compressed: { 'travel.json': compress(travel) } };
  for (const modern of [false, true]) {
    const live = manifest('bbbbbaaaaa');
    if (modern) live.files.fieldSeason = 'field/season.json';
    const calls = [];
    globalThis.islandFetch = async path => { calls.push(path); return path.includes('manifest') ? live : { online: true }; };
    const api = await import(`../src/shared/data.ts?island=${modern}`);
    await api.loadManifest();
    await setImmediate();
    const data = await api.loadVersionedData('starseaTravel');
    if (modern) assert.ok(data.online);
    else assert.deepEqual(data, JSON.parse(JSON.stringify(travel)));
    assert.equal(calls.some(path => path.endsWith('travel.json')), modern);
  }
});
