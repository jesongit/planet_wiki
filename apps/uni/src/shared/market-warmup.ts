import { loadMarketCatalog, loadVersionedData } from './data';
import { consignmentIndex, fetchShopPage, marketList } from './market-api';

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
    if (cancelled || Date.now() - last < 45_000 || !['wifi', '4g', '5g', 'web'].includes(network)) return;
    last = Date.now();
    // 含首屏报价的索引仅保留在内存。微信移动网络不额外预取静态目录和其他频道。
    void consignmentIndex().catch(() => {});
    if (network === 'wifi' || network === 'web') {
      void loadVersionedData('consignmentCatalog', { prefetch: true }).catch(() => {});
    }
    if (network === 'wifi' || network === 'web') {
      void fetchShopPage({ reuse: true }).catch(() => {});
      void marketList('crops', false, true).catch(() => {});
      if (network === 'web') void loadMarketCatalog().catch(() => {});
    }
  }
  const timer = setTimeout(() => { void start().catch(() => {}); }, 400);
  return () => { cancelled = true; clearTimeout(timer); };
}
