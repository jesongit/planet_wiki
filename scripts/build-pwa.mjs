import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const digest = value => createHash('sha256').update(value).digest('hex');

export async function buildPwa(output, routes, release) {
  const icons = [192, 512].map(size => ({
    src: `/assets/pwa/site-logo-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any',
  }));
  await writeFile(join(output, 'app.webmanifest'), JSON.stringify({
    id: '/', name: '星布谷星笺', short_name: '星布谷星笺', lang: 'zh-CN', start_url: '/', scope: '/',
    display: 'standalone', background_color: '#fff9ec', theme_color: '#126365', icons,
  }));
  const manifest = JSON.parse(await readFile(join(output, 'data/manifest.json'), 'utf8'));
  const data = Object.values(manifest.files).flat().filter(name => name !== manifest.files.consignmentCatalog)
    .map(name => `${manifest.basePath}/${name}`);
  // Use the same entry scripts, styles and modulepreloads as the rendered route.
  // Detail pages share the same code list, even when their data differs.
  async function codeFor(path) {
    const html = await readFile(join(output, path, 'index.html'), 'utf8');
    const head = html.split('<noscript>', 1)[0];
    return [...new Set([...head.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="(\/assets\/[\w.-]+\.(?:js|css))"/g)]
      .map(match => match[1]))];
  }
  const core = ['/', '/app.webmanifest', '/assets/pwa/site-logo-180.png', ...icons.map(icon => icon.src),
    '/data/manifest.json', `${manifest.basePath}/${manifest.files.home}`, ...await codeFor('/')];
  const hashes = {};
  for (const url of core) hashes[url] = digest(await readFile(join(output, url === '/' ? 'index.html' : url)));
  const lazy = {}, dependencies = [], offlineRoutes = {};
  const groups = new Map();
  for (const [path, files] of Object.entries(routes)) {
    const code = (await codeFor(path)).filter(url => !Object.hasOwn(hashes, url));
    for (const url of code) lazy[url] ??= digest(await readFile(join(output, url)));
    const required = [...files, ...code];
    const key = JSON.stringify(required);
    if (!groups.has(key)) groups.set(key, dependencies.push(required) - 1);
    offlineRoutes[path] = groups.get(key);
  }
  const worker = await readFile(new URL('./pwa-worker.js', import.meta.url), 'utf8');
  const config = JSON.stringify({ release, hashes, data, lazy, dependencies, routes: offlineRoutes });
  const version = digest(worker + config).slice(0, 20);
  await writeFile(join(output, 'sw.js'), `const VERSION = '${version}';\nconst CONFIG = ${config};\n${worker}`);
}
