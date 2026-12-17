import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fieldGroups, fieldGuides } from '../../../src/lib/field-guides.ts';
import { catalogRewards, guideContent, neighborLetters } from '../../../src/components/field/guide-content.ts';

const read = path => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');
const root = fileURLToPath(new URL('../../../', import.meta.url));
const guides = new Map(fieldGuides.map(g => [g.slug, guideContent(g.slug, root)]));

test('静态专题与目录、SEO 和公开路径一致', () => {
  assert.equal(guides.size, 13);
  const index = read('src/pages/guides/index.astro');
  const page = read('src/pages/guides/[slug].astro');
  const interactive = read('apps/uni/src/pages/field/index.vue');
  assert.match(index, /fieldGroups\.map/);
  assert.match(index, /guides\.map\(\(\{[^}]*\bhref\b[^}]*\}\)[\s\S]+href=\{href\}/);
  assert.match(interactive, /v-for="\w+ in fieldGroups"/);
  assert.match(interactive, /:href="guide\.entryHref"/);
  const grouped = fieldGroups.flatMap(({ title, guides, links }) => {
    assert.ok(guides.length && links.length, title);
    assert.ok(guides.every(guide => guide.group === title), title);
    return guides.map(guide => guide.slug);
  });
  assert.equal(grouped.length, 8);
  assert.deepEqual(grouped.sort(), [...guides.keys()].filter(slug => !['season', 'uses', 'friends', 'luca', 'recorder'].includes(slug)).sort());
  assert.match(page, /getStaticPaths/);
  assert.match(page, /const related = fieldGroups\.flatMap/);
  assert.match(page, /canonicalPath=\{catalog \? guide\.entryHref\.split\('\?'\)\[0\] : guide\.href\} noindex=\{!!catalog\}/);
  assert.doesNotMatch(page, /http-equiv|Astro\.redirect|location\.replace/);
  assert.match(page, /href=\{`\$\{guide.entryHref\}#\$\{catalog.anchor\}`\}/);
  assert.match(page, /\{catalog \? \([\s\S]*?前往[\s\S]*?\) : \(\s*<article/);
  for (const source of [index, page]) {
    assert.match(source, /<BaseLayout title=.+description=/);
    assert.doesNotMatch(source, /set:html|client:only/);
  }
  for (const { slug, title, href } of fieldGuides) {
    const content = guides.get(slug);
    assert.equal(href, `/guides/${slug}/`);
    assert.ok(title && content.note && content.links.length, slug);
    assert.equal(content.cards.length > 0, slug !== 'friends', slug);
    for (const c of content.cards) {
      assert.ok(c.title && c.lines.length && c.lines.every(line => line.trim()), slug);
      if (c.href) assert.match(c.href, /^(?:\/neighbors\/\d+\/|https:\/\/www\.bilibili\.com\/video\/)/);
    }
    assert.doesNotMatch(JSON.stringify(content), /undefined|\bNaN\b|\bnull\b|media_archive|\.planet-audit|\{\{SECRET_|data_src|<color/);
  }
});

test('无脚本的换季清单、物品用途示例及奖励在相应图鉴中展开', () => {
  const creatures = read('src/pages/creatures/_Catalog.astro');
  assert.match(read('src/pages/creatures/[id].astro'), /getStaticPaths\(\)\s*\{[^}]*return \[\];/);
  const filters = read('src/components/FilterBarSkeleton.astro');
  assert.match(creatures, /guideContent\('season'\)[\s\S]*?<details id="season-calendar"[\s\S]*?season\.cards\.map/);
  assert.match(creatures, /\/gathering\/\?tool=uses&id=41001#item-uses/);
  assert.match(filters, /kind === 'gathering' \? guideContent\('uses'\)[\s\S]*?<details id="item-uses"[\s\S]*?uses\.cards\.map/);
  assert.match(filters, /catalogRewards\(kind\)[\s\S]*?<details id="catalog-rewards"[\s\S]*?rewards\.map/);
  assert.doesNotMatch(creatures + filters + JSON.stringify([...guides]), /\/guides\/(?:season|uses|luca|recorder)\//);
  const rewardKinds = { creatures: ['水生生物', '赶海生物', '昆虫', '沐雪季万象收集度'], cooking: ['烹饪制造'], furniture: ['家具'], appearance: ['服装'], crops: ['作物果实'], flowers: ['花'], gathering: [] };
  const rows = Object.entries(rewardKinds).flatMap(([kind, expected]) => {
    const result = catalogRewards(kind, root);
    assert.deepEqual(result.map(card => card.title.split(' · ')[0]), expected, kind);
    return result.flatMap(card => card.lines);
  });
  assert.equal(rows.length, 43 + 5 + 2);
  assert.deepEqual(catalogRewards('creatures', root)[0].lines, [
    '20 · 万象礼券 ×10', '45 · 万象礼券 · 数量待核实', '70 · 万象礼券 · 数量待核实', '100 · 缀绿钓竿 ×1',
  ]);
  assert.equal(guides.get('recorder').cards.length, 1);
  assert.doesNotMatch(JSON.stringify(guides.get('recorder')), /收集数量|分类|沐雪季/);
});

test('禁用脚本时可查换季与材料、核算成长、兑换和费用', () => {
  const text = slug => JSON.stringify(guides.get(slug));
  assert.match(text('season'), /冬季结束后离开 · 34 种/);
  assert.match(text('season'), /2027-02-25 06:00/);
  assert.match(text('uses'), /三色锦鲤 · 19 道菜/);
  assert.match(text('uses'), /碎木 · 0 道菜 · 99 件家具/);
  assert.match(text('luca'), /40 级，已列出的奖励合计 800 露芽/);
  assert.match(text('luca'), /部分功能还需完成相应任务/);
  assert.match(text('recorder'), /16 级 · 48000 分/);
  assert.match(text('homes'), /106200 碎钱/);
  assert.match(text('hair'), /魔发思绪花签 ×200/);
  assert.match(text('cooking'), /完美 · 20%/);
  assert.match(text('economy'), /三色锦鲤 · 35 碎钱/);
  assert.match(text('voyage'), /寻梦星河 · 套装 1320 奇物星布/);
  assert.match(text('islets'), /星锚 ×1/);
  assert.equal(text('souvenirs').match(/数量待确认/g)?.length, 5);
  assert.equal(guides.get('cooking').cards.length, 1);
  assert.equal(guides.get('cooking').cards[0].lines.length, 4);
});

test('旧来信页不再聚合正文，友邻逐人读取，按同题同文去重', () => {
  assert.deepEqual(guides.get('friends').cards, []);
  const mail = neighborLetters(root);
  assert.equal(mail.size, 17);
  assert.equal(mail.has(1014), false);
  assert.equal([...mail.values()].flat().length, 143);
  const { residents } = JSON.parse(read('public/data/field/friends.json'));
  for (const { npcId, letters } of residents) {
    const key = ({ title, body }) => JSON.stringify([title, body]);
    const expected = new Set(letters.map(key));
    const actual = mail.get(npcId);
    assert.equal(actual.length, expected.size, String(npcId));
    assert.deepEqual(new Set(actual.map(key)), expected);
    assert.ok(actual.every(row => letters.some(item => item.id === row.id && key(row) === key(item))));
  }
  const index = read('src/pages/neighbors/index.astro');
  const detail = read('src/pages/neighbors/[id].astro');
  assert.match(detail, /getStaticPaths\(\)\s*\{[^}]*return \[\];/);
  assert.match(index, /id="neighbor-list"[\s\S]*?mail\.get\(n\.npcId\)[\s\S]*?href=\{`#letters-\$\{n\.npcId\}`\}/);
  assert.match(index, /id=\{`letters-\$\{n\.npcId\}`\}[\s\S]*?letters\.map[\s\S]*?<details [\s\S]*?letter\.body/);
});

test('静态壳使用外链样式，信封跳转到对应来信并在标题处留出空间', () => {
  const css = read('src/styles/global.css');
  const envelope = css.match(/#neighbor-list \.neighbor-card > \.letter-link\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(envelope, /position: absolute/);
  assert.match(envelope, /z-index: 1/);
  assert.match(envelope, /width: 36px/);
  assert.match(envelope, /height: 36px/);
  assert.match(css, /#neighbor-list \.letter-link \+ \.neighbor-card-head\s*\{[^}]*padding-right: 40px/);
  assert.match(read('src/pages/neighbors/index.astro'), /class="letter-link [^"]+"[\s\S]*?<\/a>\s*\)\}\s*<div class="neighbor-card-head"/);
});

test('静态公告仅提供时效和公开出处，不暴露兑换字符串', () => {
  const { offers } = JSON.parse(read('public/data/field/codes.json'));
  const content = JSON.stringify(guides.get('codes'));
  for (const o of offers) {
    assert.ok(content.includes(o.source));
    assert.match(o.deadlineSource, /^https:\/\/news\.17173\.com\//);
    assert.ok(content.includes(o.deadlineSource));
    assert.match(content, /截止时间据 17173 报道，按北京时间展示/);
    assert.ok(content.includes(o.expiresAt.slice(0, 16).replace('T', ' ')));
    assert.ok(!content.includes(o.code));
  }
});

test('公共样式兼容窄屏和现有主题', () => {
  const css = read('apps/uni/src/pages/field/field-guide.css');
  const theme = read('src/styles/global.css');
  for (const [, key] of css.matchAll(/var\((--[\w-]+)/g)) assert.ok(theme.includes(`${key}:`), key);
  assert.doesNotMatch(css, />\s*\*/);
  const body = css.match(/(?:^|\n)\.field-guide\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(body, /\bwidth:\s*100%/);
  assert.doesNotMatch(body, /max-width:/);
  assert.match(body, /font-size:\s*14px/);
  assert.match(css, /\.fg-card\s*\{[^}]*background:\s*var\(--paper-card\)/);
  assert.match(css, /@media \(max-width: 560px\)[\s\S]+?\.fg-pills \.fg-pill\s*\{[^}]*min-height:\s*30px/);
  assert.match(css, /@media \(min-width: 680px\)[\s\S]+?\.fg-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2,/);
  assert.match(css, /\.fg-pill\.is-active\s*\{[^}]*background:\s*var\(--ink\)/);
});
