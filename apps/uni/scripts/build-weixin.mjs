import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { weixinConfig } from './weixin-config.mjs';

const root = new URL('../../../', import.meta.url);
const envFile = new URL('.env', root);
const local = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {};
const { appid, env, missing } = weixinConfig(process.argv.slice(2), process.env, local);
if (missing.length) console.warn(`仅限本地调试，${missing.join('、')} 未配置，将使用应用默认地址。请勿用于预览或上传。`);
const { buildStarter } = await import('./starter-data.mjs');
env.WIKI_STARTER_FILE = await buildStarter();
const cli = createRequire(import.meta.url).resolve('@dcloudio/vite-plugin-uni/bin/uni.js');
const result = spawnSync(process.execPath, [cli, 'build', '-p', 'mp-weixin', '--outDir', '../../dist-mp-weixin'], {
  cwd: fileURLToPath(new URL('../', import.meta.url)), env, stdio: 'inherit',
});
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
const { copyFirstIcons } = await import('./copy-first-icons.mjs');
copyFirstIcons(new URL('dist-mp-weixin/', root), 'mp-weixin');
if (appid) {
  const file = new URL('dist-mp-weixin/project.config.json', root);
  const project = JSON.parse(readFileSync(file, 'utf8'));
  project.appid = appid;
  writeFileSync(file, JSON.stringify(project, null, 2) + '\n');
  console.log('已写入微信开发者工具项目 AppID');
}
