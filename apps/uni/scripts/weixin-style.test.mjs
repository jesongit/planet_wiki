import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse, compileScript } from 'vue/compiler-sfc';
import { weixinElementClasses } from './weixin-style.mjs';

const plugin = weixinElementClasses();
test('微信组件把带作用域的样式传给图片和按钮，保留虚拟节点设置', () => {
  const root = new URL('../src/', import.meta.url);
  const checked = [];
  for (const file of readdirSync(root, { recursive: true })) {
    const id = new URL(file.replaceAll('\\', '/'), root);
    if (!/\/(?:[A-Z][^/]*|detail)\.vue$/.test(id.pathname)) continue;
    const source = readFileSync(id, 'utf8');
    if (!source.includes('<style scoped>')) continue;
    const { code } = plugin.transform(source, id.pathname);
    const result = compileScript(parse(code).descriptor, { id: 'wx' });
    assert.match(result.content, /styleIsolation: ['"]shared['"]/, file);
    if (source.includes('virtualHost: true')) assert.match(result.content, /virtualHost: true/, file);
    checked.push(id.pathname.split('/').pop());
  }
  assert.equal(checked.filter(file => file === 'detail.vue').length, 2);
  for (const name of ['CatalogRewards', 'IslandResourceTags', 'IslandCreatureStars', 'SupplementalCatalog']) {
    assert.ok(checked.includes(`${name}.vue`), name);
  }
});

test('页面样式与无作用域样式不向外扩散', () => {
  for (const [file, style] of [['/src/pages/index/index.vue', ' scoped'], ['/src/components/Panel.vue', '']]) {
    const source = `<script setup>const value = 1;</script><template><view /></template><style${style}>.item{width:20px}</style>`;
    assert.equal(plugin.transform(source, file).code, source);
  }
});
