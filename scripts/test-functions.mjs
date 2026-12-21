import { run } from 'node:test';
import { spec } from 'node:test/reporters';

// 显式列出仓库中的联测。禁用文件隔离，避免空文件本身被统计为一个成功用例。
const files = [
  'scripts/stage4-journal-market.test.mjs',
  'scripts/kv-ranked.test.mjs',
  'scripts/kv-consignments.test.mjs',
  'scripts/market-d1.test.mjs',
  'scripts/market-sync.test.mjs',
  'scripts/market-transition.test.mjs',
];
const tests = run({ files, isolation: 'none' });
process.exitCode = 1;
tests.on('test:summary', ({ success, counts }) => {
  if (success && counts.passed > 0) process.exitCode = 0;
  else if (!counts.tests) console.error('没有执行 Functions 测试');
});
tests.compose(spec).pipe(process.stdout);
