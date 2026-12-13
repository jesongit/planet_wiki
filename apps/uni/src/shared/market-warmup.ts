import { loadMarketCatalog, loadVersionedData } from './data';

// 只在 H5 已开始导航到频道时调用，页面组件复用同一份目录请求。
export function warmMarketCatalog(tab: string | null) {
  const request = tab === 'consignments'
    ? loadVersionedData('consignmentCatalog', { prefetch: true })
    : loadMarketCatalog();
  void request.catch(() => {});
}
