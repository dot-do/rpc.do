import * as full from './barrel.mjs';
import './side.mjs';
export { 'é' as 'latest-price' } from './barrel.mjs';
observe(full['\u00e9']);
observe(full['e\u0301']);
observe(Object.keys(full).join(','));
