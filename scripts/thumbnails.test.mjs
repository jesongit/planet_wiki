import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { ASSET_BASE } from "../apps/uni/src/config/env.ts";
import { initThumbnails, thumbnailFor } from "../apps/uni/src/shared/thumbnails.ts";
import { installThumbnails } from "./build-thumbnails.mjs";

const hash = "123456789a";
const path = "/assets/wiki/optimized/123456789abcdef012345678.webp";
const src = ASSET_BASE + path;
const id = "abcdef012345678901234567";

test("只有同站新鲜清单的匹配记录才能启用，旧版、外站和重置均保留原图", () => {
  assert.equal(thumbnailFor(src), src);
  const icons = { o123456789abcdef012345678: id, s1: "../other" };
  initThumbnails({ hash, thumbnails: { hash: "123456789b", icons } });
  assert.equal(thumbnailFor(src), src);
  initThumbnails({ hash, thumbnails: { hash, icons } });
  assert.equal(thumbnailFor(src), `${ASSET_BASE}/thumbnails/${id}.webp`);
  for (const url of [src + "?v=1", "https://other.invalid" + path, ASSET_BASE + "/assets/standalone/1.png", ""]) {
    assert.equal(thumbnailFor(url), url);
  }
  initThumbnails({ hash });
  assert.equal(thumbnailFor(src), src);
  initThumbnails({ hash, thumbnails: { hash, icons } });
  initThumbnails(null);
  assert.equal(thumbnailFor(src), src);
});

test("只安装当前图标，排除预览和已变化图片，按内容去重且不覆盖原图", async t => {
  const tmp = await mkdtemp(join(tmpdir(), "wiki-icons-"));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const dir = join(tmp, "dist-h5");
  const version = join(dir, "data/v", hash);
  const manifest = join(dir, "data/manifest.json");
  const pack = join(tmp, "pack.json");
  await mkdir(version, { recursive: true });
  await mkdir(join(dir, "assets/standalone"), { recursive: true });
  await writeFile(manifest, JSON.stringify({ hash, files: { furnitureIndex: "index.json" } }));
  const paths = [1, 2, 3, 4].map(i => `/assets/standalone/${i}.png`);
  await writeFile(join(version, "index.json"), JSON.stringify([{ icon: paths[0], preview: paths[1] }, { icon: paths[2] }, { icon: paths[3] }]));
  const sharp = createRequire(import.meta.resolve("astro"))("sharp");
  const original = await sharp({ create: { width: 512, height: 256, channels: 4, background: "#12345680" } }).png().toBuffer();
  const bytes = await sharp(original).resize(128).webp().toBuffer();
  const source = createHash("sha256").update(original).digest("hex");
  for (const name of paths) await writeFile(join(dir, name), original);
  const entries = paths.map((path, i) => ({ path, source: i === 2 ? "old" : source, webp: bytes.toString("base64") }));
  await writeFile(pack, JSON.stringify(Array(129).fill(entries[0])));
  await assert.rejects(installThumbnails(dir, pack), /无效缩略图包/);
  await writeFile(pack, JSON.stringify(entries));
  await installThumbnails(dir, pack);
  const current = JSON.parse(await readFile(manifest));
  const { icons } = current.thumbnails;
  assert.deepEqual(Object.keys(icons), ["s1", "s4"]);
  assert.equal(icons.s1, icons.s4);
  initThumbnails(current);
  const url = thumbnailFor(ASSET_BASE + paths[0]);
  assert.deepEqual(await readFile(join(dir, url.slice(ASSET_BASE.length))), bytes);
  assert.deepEqual(await readFile(join(dir, paths[0])), original);
  await assert.rejects(installThumbnails(dir, pack), /新的 H5 构建/);
  initThumbnails(null);
});
