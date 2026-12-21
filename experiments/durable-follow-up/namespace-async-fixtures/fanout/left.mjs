import * as outer from './barrel.mjs';
export const left = outer['data-view']['live-value'];
observe(20);
observe(left);
observe(outer['data-view']['live-value']);
