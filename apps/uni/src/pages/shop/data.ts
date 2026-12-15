// #ifdef MP-WEIXIN
import { registerCatalogData } from '../../shared/data';
declare const __SHOP_STARTER__: Record<string, string>;
if (typeof __SHOP_STARTER__ !== 'undefined') registerCatalogData(__SHOP_STARTER__);
// #endif
export { catalogError, loadVersionedData } from '../../shared/data';
