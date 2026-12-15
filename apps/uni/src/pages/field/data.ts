// #ifdef MP-WEIXIN
import { registerFieldData } from '../../shared/data';
declare const __FIELD_STARTER__: Record<string, string>;
if (typeof __FIELD_STARTER__ !== 'undefined') registerFieldData(__FIELD_STARTER__);
// #endif
export { catalogError, loadVersionedData } from '../../shared/data';
