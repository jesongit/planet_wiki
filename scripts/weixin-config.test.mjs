import assert from 'node:assert/strict';
import { test } from 'node:test';
import { weixinConfig } from '../apps/uni/scripts/weixin-config.mjs';

const bases = {
  VITE_API_BASE: 'https://api.example.com',
  VITE_DATA_BASE: 'https://data.example.com',
  VITE_ASSET_BASE: 'https://img.example.com',
};

test('微信本地允许缺省并列出告警项，参数拼错或混用不可降级', () => {
  for (const args of [[], ['--local']]) {
    const { env, missing } = weixinConfig(args, { VITE_API_BASE: '  ' }, {});
    assert.deepEqual(missing, Object.keys(bases));
    assert.deepEqual(env, {});
  }
  assert.throws(() => weixinConfig(['--preveiw'], {}, {}));
  assert.throws(() => weixinConfig(['--local', '--upload'], {}, {}));
});

for (const mode of ['--preview', '--upload']) {
  test(`微信 ${mode} 禁止单项缺失或空值回落，允许分别配置三个域`, () => {
    for (const key of Object.keys(bases)) {
      const partial = { ...bases };
      delete partial[key];
      assert.throws(() => weixinConfig([mode], {}, partial), new RegExp(key));
      assert.throws(() => weixinConfig([mode], { [key]: ' ' }, bases), new RegExp(key));
    }
    const result = weixinConfig([mode], { VITE_DATA_BASE: ' https://DATA.example.com/ ', WX_APP_SECRET: 'mock' }, { ...bases, VITE_DATA_BASE: 'https://old.example.com' });
    assert.deepEqual(result.env, bases);
    assert.deepEqual(result.missing, []);
  });
}

test('微信三个根地址禁止路径、凭据、查询、片段及非 HTTPS 地址', () => {
  for (const key of Object.keys(bases)) {
    for (const value of ['bad', 'http://example.com', 'https://localhost', 'https://127.0.0.1', 'https://bad..example.com', 'https://user:pass@example.com', 'https://example.com/data', 'https://example.com/data/..', 'https://example.com//', 'https://example.com\\data', 'https://example.com?x', 'https://example.com#']) {
      assert.throws(() => weixinConfig(['--preview'], { [key]: value }, bases), new RegExp(key));
    }
  }
});
