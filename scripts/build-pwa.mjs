import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const digest = value => createHash('sha256').update(value).digest('hex');

export async function buildPwa(output, routes, release) {
  const icons = [192, 512].map(size => ({
    src: `/assets/pwa/starnote-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any',
  }));
  await writeFile(join(output, 'app.webmanifest'), JSON.stringify({
    id: '/', name: '星布谷星笺', short_name: '星布谷星笺', lang: 'zh-CN', start_url: '/', scope: '/',
    display: 'standalone', background_color: '#fff9ec', theme_color: '#126365', icons,
  }));
  const manifest = JSON.parse(await readFile(join(output, 'data/manifest.json'), 'utf8'));
  const data = Object.values(manifest.files).flat().filter(name => name !== manifest.files.consignmentCatalog)
    .map(name => `${manifest.basePath}/${name}`);
  // Include lazy JS so navigation can resolve the original route even without a network.
  const modules = (await readdir(join(output, 'assets'))).filter(file => /\.(js|css)$/.test(file)).sort();
  const core = ['/', '/app.webmanifest', '/assets/pwa/starnote-180.png', ...icons.map(icon => icon.src),
    '/data/manifest.json', `${manifest.basePath}/${manifest.files.home}`, ...modules.map(file => `/assets/${file}`)];
  const hashes = {};
  for (const url of core) hashes[url] = digest(await readFile(join(output, url === '/' ? 'index.html' : url)));
  const worker = await readFile(new URL('./pwa-worker.js', import.meta.url), 'utf8');
  const config = JSON.stringify({ release, hashes, data, routes });
  const version = digest(worker + config).slice(0, 20);
  await writeFile(join(output, 'sw.js'), `const VERSION = '${version}';\nconst CONFIG = ${config};\n${worker}`);
}
