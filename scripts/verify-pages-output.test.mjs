import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { verifyMiniProgram } from './verify-pages-output.mjs';

test('微信主包容量分级提醒只统计主包，主包和分包各自超过 2 MiB 才阻断', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'planet-mp-size-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const mib = 1024 ** 2;
  const config = JSON.stringify({ subPackages: [{ root: 'pages/mutual/' }] });
  await writeFile(join(dir, 'app.json'), config);
  await mkdir(join(dir, 'pages/mutual'), { recursive: true });
  const market = join(dir, 'pages/mutual/index.js');
  await writeFile(market, Buffer.alloc(2 * mib));
  for (let i = 1; i <= 5; i++) await writeFile(join(dir, `${i}.js`), Buffer.alloc(i * 1024));
  const entry = join(dir, 'app.js');
  await writeFile(entry, '');
  const logs = [], warnings = [];
  t.mock.method(console, 'log', line => logs.push(line));
  t.mock.method(console, 'warn', line => warnings.push(line));
  async function check(bytes) {
    logs.length = warnings.length = 0;
    await truncate(entry, bytes - Buffer.byteLength(config) - 15 * 1024);
    await verifyMiniProgram(dir);
  }
  await check(1.5 * mib);
  assert.match(logs.at(-1), /75\.00%，剩余 512\.0 KiB/);
  assert.deepEqual(warnings, []);
  await check(Math.ceil(1.6 * mib));
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /1\.6 MiB/);
  await check(Math.ceil(1.8 * mib));
  assert.match(warnings[1], /1\.8 MiB/);
  assert.deepEqual(warnings[1].split('\n').slice(1).map(line => line.split(' ')[0]), ['app.js', '5.js', '4.js', '3.js', '2.js']);
  assert.match(warnings[1], /5\.js\s+5\.0 KiB/);
  await check(2 * mib);
  await assert.rejects(check(2 * mib + 1), /主包超过 2 MiB/);
  await truncate(market, 2 * mib + 1);
  await assert.rejects(check(mib), /分包 pages\/mutual 超过 2 MiB/);
});
