// #ifdef MP-WEIXIN
import { registerCatalogData } from '../../shared/data';
declare const __GARDENING_STARTER__: Record<string, string>;
if (typeof __GARDENING_STARTER__ !== 'undefined') registerCatalogData(__GARDENING_STARTER__);
// #endif
export { catalogError, loadVersionedData } from '../../shared/data';
