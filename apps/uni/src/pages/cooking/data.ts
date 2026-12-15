// #ifdef MP-WEIXIN
import { registerCatalogData } from '../../shared/data';
declare const __COOKING_STARTER__: Record<string, string>;
if (typeof __COOKING_STARTER__ !== 'undefined') registerCatalogData(__COOKING_STARTER__);
// #endif
export { catalogError, loadVersionedData } from '../../shared/data';
