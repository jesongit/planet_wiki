import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const root = new URL('../../../', import.meta.url);
const envFile = new URL('.env', root);
const local = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {};
const read = key => (process.env[key] ?? local[key] ?? '').trim();
const appid = read('WX_APPID');
if (appid && !/^wx[0-9a-f]{16}$/i.test(appid)) throw new Error('WX_APPID 格式无效');

// 只有公开的请求地址进入 Vite，微信密钥和上传私钥不参与客户端打包。
const env = { ...process.env };
for (const key of ['WX_APP_SECRET', 'MP_SESSION_SECRET', 'WX_CI_PRIVATE_KEY_PATH', 'SLINK_ADMIN_TOKEN']) delete env[key];
for (const key of ['VITE_API_BASE', 'VITE_DATA_BASE', 'VITE_ASSET_BASE']) {
  const value = read(key);
  if (!value) continue;
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw new Error(`${key} 必须使用 HTTPS 公开地址`);
  env[key] = value.replace(/\/$/, '');
}
const { buildStarter } = await import('./starter-data.mjs');
env.WIKI_STARTER_FILE = await buildStarter();
const cli = createRequire(import.meta.url).resolve('@dcloudio/vite-plugin-uni/bin/uni.js');
const result = spawnSync(process.execPath, [cli, 'build', '-p', 'mp-weixin', '--outDir', '../../dist-mp-weixin'], {
  cwd: fileURLToPath(new URL('../', import.meta.url)), env, stdio: 'inherit',
});
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
const { copyFirstIcons } = await import('./copy-first-icons.mjs');
copyFirstIcons(new URL('dist-mp-weixin/', root));
if (appid) {
  const file = new URL('dist-mp-weixin/project.config.json', root);
  const project = JSON.parse(readFileSync(file, 'utf8'));
  project.appid = appid;
  writeFileSync(file, JSON.stringify(project, null, 2) + '\n');
  console.log('已写入微信开发者工具项目 AppID');
}
