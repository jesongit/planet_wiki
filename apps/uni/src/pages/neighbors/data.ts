// #ifdef MP-WEIXIN
import { registerFieldData } from '../../shared/data';
declare const __NEIGHBORS_STARTER__: Record<string, string>;
if (typeof __NEIGHBORS_STARTER__ !== 'undefined') registerFieldData(__NEIGHBORS_STARTER__);
// #endif
export { catalogError, loadVersionedData } from '../../shared/data';
