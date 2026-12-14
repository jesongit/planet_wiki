import { test } from 'node:test';
import assert from 'node:assert/strict';
import { themes, tags, candidateGroups, parseQuestion, addedGrade } from '../src/lib/appraisal.ts';

test('梗力题目仅匹配可用组合，长标签优先', () => {
  let count = 0;
  for (const theme of themes) for (const tag of tags) {
    const result = parseQuestion(`${theme.name} ${tag.name}`);
    assert.equal(result.theme, theme);
    assert.equal(result.tag, theme.tagIds.includes(tag.id) ? tag : undefined);
    if (result.tag) count++;
  }
  assert.equal(count, 833);
  assert.equal(parseQuestion('怪异的炖菜或甜点').tag, undefined);
  assert.equal(parseQuestion('炖菜').tag, undefined);
});

test('候选保留全部并列项和未知品质', () => {
  const items = tags.flatMap(t => t.items);
  assert.equal(new Set(items.map(i => i.id)).size, 564);
  assert.equal(items.filter(i => i.rank === null).length, 17);
  for (const tag of tags) {
    const groups = candidateGroups(tag);
    assert.deepEqual(groups.flatMap(g => g.items), [...tag.items].sort((a,b) => (b.rank ?? -1) - (a.rank ?? -1) || a.id - b.id));
    assert.equal(groups[0].grade, '稀有度 ' + (['蜻蜓','蜜蜂','海星'].includes(tag.name) ? 'A' : tag.name === '竹子' ? 'B' : 'S'));
  }
  assert.equal(candidateGroups(parseQuestion('怪异的炖菜').tag)[0].items.length, 5);
});

test('梗力加价按结算顺序向下取整，异常价格不评级', () => {
  for (const [value, grade] of [['0','B'],['99','B'],['100','A'],['149','A'],['150','S'],['1099','S'],['1100',undefined]]) {
    assert.equal(addedGrade('100',value)?.grade,grade);
  }
  assert.equal(addedGrade('3','2').percent,-34);
  for (const value of ['', '0', '-1', '1.5', '9007199254740992']) assert.equal(addedGrade(value,'100'), undefined);
});
