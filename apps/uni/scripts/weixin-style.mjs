import { readFileSync } from 'node:fs';
import { parse } from 'vue/compiler-sfc';

// uni-app converts HTML elements to view in WXML. Preserve their type for
// selectors such as .bottom-mascot-brand strong without changing the Web DOM.
const html = new Set('div main nav header footer section aside article p h1 h2 h3 h4 h5 h6 strong b em i small span time mark ul ol li dl dt dd figure figcaption details summary table thead tbody tr th td blockquote code kbd'.split(' '));
export function weixinElementClasses() {
  const routes = JSON.parse(readFileSync(new URL('../src/pages.json', import.meta.url), 'utf8'));
  const pages = new Set([
    ...routes.pages.map(page => page.path),
    ...routes.subPackages.flatMap(pkg => pkg.pages.map(page => `${pkg.root}/${page.path}`)),
  ]);
  return {
    name: 'wiki-weixin-element-classes', enforce: 'pre',
    transform(source, id) {
      if (!id.endsWith('.vue') || id.includes('node_modules')) return;
      const { template, styles, scriptSetup } = parse(source, { filename: id, sourceMap: false }).descriptor;
      if (!template?.ast) return;
      const edits = [];
      function visit(node) {
        if (html.has(node.tag)) {
          const attr = node.props.find(prop => prop.type === 6 && prop.name === 'class');
          const offset = attr?.value ? attr.value.loc.start.offset + 1 : node.loc.start.offset + 1 + node.tag.length;
          edits.push([offset, attr?.value ? `wx-${node.tag} ` : ` class="wx-${node.tag}"`]);
        }
        node.children?.forEach(visit);
      }
      visit(template.ast);
      for (const [offset, insertion] of edits.reverse()) source = source.slice(0, offset) + insertion + source.slice(offset);
      // 微信默认 addGlobalClass 只接收页面样式，无法将组件内的尺寸传给 WikiImage、WikiButton 等子组件。
      // 仅共享带 Vue 作用域类的组件样式，保留页面和无作用域样式的原有隔离规则。
      const path = id.replaceAll('\\', '/').split('/src/').pop().replace(/\.vue$/, '');
      if (/^(components|pages)\//.test(path) && !pages.has(path) && scriptSetup && styles.length && styles.every(style => style.scoped)) {
        const script = scriptSetup.content;
        let updated;
        if (!script.includes('defineOptions(')) updated = `\ndefineOptions({ options: { styleIsolation: 'shared' } });${script}`;
        else if (/styleIsolation\s*:/.test(script)) updated = script.replace(/styleIsolation\s*:\s*['"]apply-shared['"]/, "styleIsolation: 'shared'");
        else updated = script.replace(/defineOptions\(\{\s*options:\s*\{/, "$& styleIsolation: 'shared',");
        if (!/styleIsolation:\s*['"]shared['"]/.test(updated)) throw new Error(`请核对微信组件样式隔离设置 ${id}`);
        source = source.replace(script, () => updated);
      }
      return { code: source, map: null };
    },
  };
}

function selectors(selector) {
  // Expand simple selector lists before targeting WXSS, which rejects :is().
  const group = /:(?:is|where)\(([^()]+)\)/.exec(selector);
  if (group) return group[1].split(',').flatMap(part => selectors(selector.replace(group[0], part.trim())));
  if (/:(?:has|where|is|not)\(|:hover|:focus|:visited|:target|:popover-open|::(?:backdrop|-webkit|placeholder)|(?:^|[\s>+~])select\b(?!-)|\*/.test(selector)) return [];
  const mapped = selector.replace(/\[data-theme=["']?night["']?\]/g, '.theme-night')
    .replace(/:root\b/g, 'page')
    .replace(/(^|[\s>+~])([a-z][\w-]*)/g, (_, prefix, tag) => {
      const native = { html: 'page', body: 'page', img: 'image', a: '.wiki-anchor', svg: '.mini-icon', dialog: '.wiki-modal' };
      return prefix + (html.has(tag) ? '.wx-' + tag : native[tag] ?? tag);
    });
  return [mapped];
}

// Run after Vite has resolved CSS imports. All platforms read the same sources.
export function weixinStyle() {
  return {
    postcssPlugin: 'wiki-weixin-style',
    Once(root) {
      root.walkAtRules(at => {
        if (['font-face', 'supports', 'container'].includes(at.name) || /prefers-reduced-motion|hover:/.test(at.params)) at.remove();
        else if (at.name === 'media') at.params = at.params.replace(/width\s*>\s*(\d+)px/g, (_, n) => `min-width: ${Number(n) + 1}px`);
      });
      root.walkRules(rule => {
        if (rule.parent.type === 'atrule' && rule.parent.name.endsWith('keyframes')) return;
        const list = [...new Set(rule.selectors.flatMap(selectors))];
        if (list.length) rule.selectors = list;
        else rule.remove();
      });
      root.walkDecls(decl => {
        if (decl.prop === 'cursor' || /url\(['"]?\/assets\//.test(decl.value)) return decl.remove();
        decl.value = decl.value.replace(/(\d*\.?\d+)rem\b/g, (_, n) => `${Math.round(Number(n) * 1400) / 100}px`)
          .replace(/(\d)dvh\b/g, '$1vh');
      });
    },
  };
}
