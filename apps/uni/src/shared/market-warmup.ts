import { loadMarketCatalog, loadVersionedData } from './data';

async function connection() {
  // #ifdef H5
  const network = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (!navigator.onLine || network?.saveData || /2g$/.test(network?.effectiveType ?? '')) return 'none';
  return network?.effectiveType === '3g' ? 'none' : 'web';
  // #endif
  // #ifndef H5
  return new Promise<string>(resolve => uni.getNetworkType({
    success: res => resolve(res.networkType), fail: () => resolve('unknown'),
  }));
  // #endif
}

let last = -Infinity;
export function warmMarkets() {
  let cancelled = false;
  async function start() {
    const network = await connection();
    if (cancelled || Date.now() - last < 45_000 || !['wifi', 'web'].includes(network)) return;
    last = Date.now();
    // 只预取静态目录。实时榜单由当前打开的频道加载，避免首页和其他频道并发触发三次回源。
    void loadVersionedData('consignmentCatalog', { prefetch: true }).catch(() => {});
    if (network === 'web') void loadMarketCatalog().catch(() => {});
  }
  const timer = setTimeout(() => { void start().catch(() => {}); }, 400);
  return () => { cancelled = true; clearTimeout(timer); };
}
