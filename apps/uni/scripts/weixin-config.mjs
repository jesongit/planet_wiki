const bases = ['VITE_API_BASE', 'VITE_DATA_BASE', 'VITE_ASSET_BASE'];

function httpsOrigin(key, value) {
  // Validate the raw form too: URL normalizes /data/.., empty ?/# and backslashes.
  const url = URL.parse(value);
  const domain = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;
  if (!/^https:\/\/[^\s/?#@\\]+\/?$/i.test(value) || !url || url.pathname !== '/' || !domain.test(url.hostname)) {
    throw new Error(`${key} 必须是 HTTPS 根地址，例如 https://example.com，不能附带 /data 等路径、账号、查询或片段`);
  }
  return url.origin;
}

export function weixinConfig(args, processEnv, localEnv) {
  if (args.length > 1 || (args.length && !['--local', '--preview', '--upload'].includes(args[0]))) {
    throw new Error('微信构建仅接受单个参数 --local、--preview 或 --upload');
  }
  const read = key => (processEnv[key] ?? localEnv[key] ?? '').trim();
  const appid = read('WX_APPID');
  if (appid && !/^wx[0-9a-f]{16}$/i.test(appid)) throw new Error('WX_APPID 格式无效');

  const env = { ...processEnv };
  for (const key of ['WX_APP_SECRET', 'MP_SESSION_SECRET', 'WX_CI_PRIVATE_KEY_PATH', 'SLINK_ADMIN_TOKEN']) delete env[key];
  const missing = bases.filter(key => !read(key));
  if (missing.length && (args[0] === '--preview' || args[0] === '--upload')) {
    throw new Error(`微信预览或上传前须配置 ${missing.join('、')}`);
  }
  for (const key of bases) {
    const value = read(key);
    if (value) env[key] = httpsOrigin(key, value);
    else delete env[key];
  }
  return { appid, env, missing };
}
