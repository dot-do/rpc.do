import * as outer from './barrel.mjs';
import './side.mjs';
export const result = outer['data-view']['run-now']();
export { result as 'latest-price' };
observe(result);
