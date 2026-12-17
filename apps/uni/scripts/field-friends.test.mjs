import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { computed, ref, shallowRef, watch, nextTick } from 'vue';
import { parse, compileScript, compileTemplate } from 'vue/compiler-sfc';
import { friendDestination } from '../src/pages/field/lib/friends.ts';
import { groupLetters, hasLetters, readLetters } from '../src/pages/neighbors/letters.ts';
import { senderId } from '../src/shared/neighbor-letters.ts';
import { shareCard, shareTimeline } from '../src/shared/weixin-share.ts';
import { resolveLegacyPath, toLegacyUrl } from '../src/shared/routes.ts';
import { remainingCost, rewardText } from '../src/pages/field/lib/souvenirs.ts';

const load = slug => JSON.parse(readFileSync(new URL(`../../../public/data/field/${slug}.json`, import.meta.url), 'utf8'));
const page = name => readFileSync(new URL(`../src/pages/${name}.vue`, import.meta.url), 'utf8');
const { residents } = load('friends');
const { routes, exchanges } = load('souvenirs');
const neighbors = load('../neighbors');
const frost = residents.find(row => row.npcId === 1005);
const list = (person, query) => groupLetters(person.letters, query).flatMap(group => group.items);

test('18 张档案仅 17 个信封，新旧投影一致，无孤儿或误分配', () => {
  assert.equal(neighbors.length, 18);
  assert.equal(residents.length, 17);
  for (const row of residents) assert.equal(neighbors.find(p => p.npcId === row.npcId)?.name, row.name);
  for (const row of neighbors) {
    const count = residents.find(p => p.npcId === row.npcId)?.letters.length;
    assert.equal(hasLetters(row), Boolean(count));
    assert.equal(hasLetters({ ...row, letterCount: count }), Boolean(count));
    assert.equal(hasLetters({ ...row, letters: [] }), false);
  }
  assert.deepEqual(neighbors.filter(p => !hasLetters(p)).map(p => p.name), ['图塔']);
  assert.equal(new Set(residents.flatMap(row => row.letters.map(letter => letter.id))).size, 144);
});

test('正文按场景分组，5004/5005 同题同文合一，同题异文保留各自的信件', () => {
  const unique = residents.flatMap(row => list(row));
  assert.equal(unique.length, 143);
  assert.deepEqual(unique.filter(item => item.title === '差点忘记的礼物').map(item => item.id), [5004]);
  assert.equal(list(frost).length, 7);
  assert.deepEqual(list(frost, ' 背包满了 ').map(item => item.id), [2001, 2002]);
  assert.deepEqual(list(frost, '你的背包满了').map(item => item.label), ['你的背包满了 · 1', '你的背包满了 · 2']);
  assert.deepEqual(list(frost, '到访邀请 来我家').map(item => item.id), [3410]);
  assert.equal(list(frost, '无此来信').length, 0);
  assert.deepEqual(groupLetters(frost.letters).map(group => [group.title, group.items.length]), [['背包已满',3],['礼物回赠',3],['到访邀请',1]]);
});

test('新版详情直接复用正文，旧站按 NPC ID 和姓名懒读，支持重试', async () => {
  const archive = async () => ({ residents });
  assert.equal(await readLetters(frost, () => assert.fail('重复读取')), frost.letters);
  const profile = { name: frost.name, npcId: frost.npcId };
  await assert.rejects(readLetters(profile, async () => { throw Error('offline'); }), /offline/);
  assert.equal(await readLetters(profile, archive), frost.letters);
  assert.deepEqual(await readLetters({ ...profile, name:'其他' }, archive), []);
});

test('旧页仅重定向，参数编码、详情锚点和列表路由可往返', () => {
  assert.equal(friendDestination({ id:'1005' }).web, '/neighbors/?id=1005#letters');
  assert.equal(friendDestination({ id:'1005' }).mini, '/pages/neighbors/index?id=1005&anchor=letters');
  for (const id of [undefined, '0', '-1', '01', '0x3ed', '1005&x=2', '1014', '9999']) {
    assert.equal(friendDestination({ id }).web, '/neighbors/');
    assert.equal(friendDestination({ id }).mini, '/pages/neighbors/index');
  }
  const q = '背包?&= 稀有';
  assert.equal(friendDestination({id:'1005', q}).web, `/neighbors/?id=1005&q=${encodeURIComponent(q)}#letters`);
  for (const url of ['/neighbors/?letters=1005','/neighbors/?id=1005#letters','/guides/friends/?id=1005']) {
    assert.equal(toLegacyUrl(resolveLegacyPath(url)), url);
  }
});

test('列表、详情和旧分享分别限制共享参数，拒绝携带搜索及导入码', () => {
  for (const [path, expected] of [['neighbors/index','id=1005&anchor=letters'],['field/friends','id=1005'],['shop/index','']]) {
    const page = { path: `/pages/${path}`, title:'友邻', query:{ id:1005, anchor:'letters', q:'私密', code:'A' } };
    assert.equal(shareCard(page).path, page.path + (expected ? '?' + expected : ''));
    assert.equal(shareTimeline(page).query, expected);
  }
  assert.equal(shareTimeline({ path:'/pages/neighbors/index', query:{ letters:1005 } }).query, 'letters=1005');
  for (const invalid of ['0', '-1', '01', '1005&code=1', '1e3', '1234567890123456']) {
    assert.equal(shareTimeline({ path:'/pages/neighbors/index', query:{ id: invalid, letters: invalid } }).query, '');
  }
});

test('列表、详情、单人弹窗和转跳页均可编译，分包无反向依赖及重复正文入口', () => {
  for (const name of ['neighbors/index', 'neighbors/detail', 'neighbors/NeighborLetters', 'field/friends']) {
    const source = page(name);
    const { descriptor, errors } = parse(source, { filename: name });
    assert.deepEqual(errors, []);
    const { bindings } = compileScript(descriptor, { id: name });
    const compiled = compileTemplate({ filename:name, id:name, source:descriptor.template.content, compilerOptions:{ bindingMetadata:bindings } });
    assert.deepEqual(compiled.errors, []);
    assert.doesNotMatch(source, /搜索全部来信|\/guides\/friends\/|from ['"][^'"]+\/(field|neighbors)\//);
    if (name.endsWith('NeighborLetters')) {
      assert.match(source, /<WikiDialog panel="neighbor-letters"/);
      assert.match(source, /from '.\/data'/);
      assert.match(source, /v-if="open === letter.id" class="letter-body"/);
    } else if (name.startsWith('neighbors')) {
      if (name === 'neighbors/index') {
        assert.equal(source.match(/<NeighborLetters\b/g)?.length, 1);
        assert.match(source, /<NeighborDetail v-if="detailId && !selection && !sender"/);
        assert.match(source, /@follow="openDetail\(neighbor.npcId\)"/);
      } else {
        assert.match(source, /<WikiDialog panel="neighbor-detail"/);
        assert.doesNotMatch(source, /onLoad|onShareAppMessage|onShareTimeline|WikiShell|<NeighborLetters\b/);
      }
      assert.doesNotMatch(source, /letter\.body|fieldFriends/);
    } else {
      assert.match(source, /window\.location\.replace\(destination\.value\.web\)/);
      assert.match(source, /uni\.redirectTo\(\{ url: destination\.value\.mini \}\)/);
      assert.doesNotMatch(source, /fieldFriends|from '.\/data'|v-for/);
    }
  }
  assert.match(page('neighbors/index'), /<\/WikiLink>\s*<WikiButton v-if="hasLetters\(neighbor\)" class="neighbor-letter-button"[^>]*@click.stop="letterId = neighbor.npcId"/);
});

test('来信搜索只绑定一次更新事件，输入和清空均收起已拆的信', async () => {
  const { descriptor } = parse(page('neighbors/NeighborLetters'));
  const field = descriptor.template.content.match(/<SearchField\b[\s\S]*?\/>/)[0];
  assert.doesNotMatch(field, /\sv-model\b/);
  assert.match(field, /:model-value="query"/);
  assert.deepEqual(field.match(/@update:model-?value="[^"]+"/gi), ['@update:model-value="updateQuery"']);
  const script = descriptor.scriptSetup.content.replace(/^import .*$/gm, '');
  const deps = { computed, ref, shallowRef, readLetters, groupLetters,
    defineProps: () => ({ person: frost }), defineEmits: () => () => {} };
  const state = Function(...Object.keys(deps), stripTypeScriptTypes(script) + '\nreturn { open, count, updateQuery };')(...Object.values(deps));
  await Promise.resolve();
  for (const [query, count] of [['背包满了', 2], ['', 7]]) {
    state.open.value = 2001;
    state.updateQuery(query);
    assert.equal(state.open.value, 0);
    assert.equal(state.count.value, count);
  }
});

async function launch(name, options, fields, emit) {
  const script = parse(page(name)).descriptor.scriptSetup.content.replace(/^import .*$/gm, '');
  let card, timeline;
  const deps = { computed, ref, shallowRef, watch, nextTick, hasLetters, senderId, shareCard, shareTimeline,
    useCatalogDialog: () => {
      const detailId = ref(0);
      return { detailId, openDetail: id => { detailId.value = id; }, closeDetail: () => { detailId.value = 0; } };
    },
    defineProps: () => options, defineEmits: () => emit, onUnmounted: () => {},
    onShareAppMessage: fn => { card = fn; }, onShareTimeline: fn => { timeline = fn; },
    getCurrentInstance: () => null, uni: { setNavigationBarTitle() {} }, loadListData: async () => neighbors,
    useCatalogBatch: () => ({}), loadVersionedData: async () => neighbors, asset: path => path,
    pageOptions: opts => opts, onLoad: fn => fn(options), scrollToAnchor: () => assert.fail('来信入口不应滚动') };
  const state = Function(...Object.keys(deps), stripTypeScriptTypes(script) + `\nreturn { ${fields} };`)(...Object.values(deps));
  await Promise.resolve();
  return { ...state, card, timeline };
}

test('旧信封和新详情入口复用列表分享，关闭来信和返回后移除对应参数', async () => {
  const list = await launch('neighbors/index', { letters:'1005' }, 'sender, letterId, closeLetters');
  assert.equal(list.sender.value.name, '幻雪');
  assert.equal(list.card().path, '/pages/neighbors/index?id=1005&anchor=letters');
  list.letterId.value = 1014;
  assert.equal(list.timeline().query, '');
  list.closeLetters();
  assert.equal(list.card().path, '/pages/neighbors/index');
  const state = await launch('neighbors/index', { id:'1005', anchor:'letters', q:'背包' },
    'detailId, detailAnchor, detailSender, sender, letterQuery, keyword, closeLetters, closeDetail, openDetail');
  const props = { npcId: state.detailId.value, anchor: state.detailAnchor.value };
  const detail = await launch('neighbors/detail', props, 'jump, scrollTarget', (event, person) => {
    assert.equal(event, 'letters');
    state.detailSender.value = person;
  });
  assert.equal(state.keyword.value, '');
  assert.equal(state.letterQuery.value, '背包');
  assert.equal(state.sender.value.name, '幻雪');
  assert.equal(state.card().path, '/pages/neighbors/index?id=1005&anchor=letters');
  state.closeLetters();
  assert.equal(state.timeline().query, 'id=1005');
  await detail.jump('gifts');
  assert.equal(detail.scrollTarget.value, 'gifts');
  await detail.jump('letters');
  assert.equal(state.timeline().query, 'id=1005&anchor=letters');
  state.closeDetail();
  await nextTick();
  assert.equal(state.sender.value, undefined);
  assert.equal(state.card().path, '/pages/neighbors/index');
  state.openDetail(5);
  assert.equal(state.detailAnchor.value, '');
  assert.equal(state.timeline().query, 'id=5');
});

test('三条路线每档只扣一次，所有区间与配置累计消耗吻合', () => {
  for (const route of routes) {
    const cumulative = [0, ...route.levels.map(level => level.cumulativeCost)];
    for (let from = 0; from <= 12; from++) {
      for (let to = from; to <= 12; to++) assert.equal(remainingCost(route, from, to), cumulative[to] - cumulative[from]);
    }
    assert.equal(remainingCost(route, 0, 12), 114);
    assert.equal(remainingCost(route, 11, 12), 13);
    for (const [from, to] of [[1, 0], [-1, 2], [1.5, 6], [0, 13], [0, NaN]]) assert.equal(remainingCost(route, from, to), null);
  }
  assert.equal(routes.reduce((sum, route) => sum + remainingCost(route, 0, 12), 0), 342);
});

test('未知数量单独展示，星铃兑换和已知数量按实际值显示', () => {
  const rows = routes.flatMap(r => r.levels.flatMap(step => step.rewards));
  assert.equal(rows.filter(item => rewardText(item) === '露芽（数量未知）').length, 5);
  for (const row of [...rows, ...exchanges]) {
    if (row.qty !== null) assert.equal(rewardText(row), `${row.name} ×${row.qty}`);
  }
  assert.equal(rewardText({ name: '测试', qty: 0 }), '测试 ×0');
});
