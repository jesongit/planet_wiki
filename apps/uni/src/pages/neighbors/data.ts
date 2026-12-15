// #ifdef MP-WEIXIN
import { registerFieldData, registerCatalogData } from '../../shared/data';
declare const __GIFTS_STARTER__: Record<string, string>;
if (typeof __GIFTS_STARTER__ !== 'undefined') registerCatalogData(__GIFTS_STARTER__);
declare const __NEIGHBORS_STARTER__: Record<string, string>;
if (typeof __NEIGHBORS_STARTER__ !== 'undefined') registerFieldData(__NEIGHBORS_STARTER__);
// #endif
export { catalogError, loadListData, loadVersionedData } from '../../shared/data';
