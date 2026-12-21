import * as outer from './barrel.mjs';
import './side.mjs';
export { 'live-value' as latest } from './producer.mjs';
observe(outer['data-view']['live-value']);
