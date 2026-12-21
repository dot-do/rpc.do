import baseline, { 'x-y' as live, plain } from './barrel.mjs';
import * as outer from './barrel.mjs';
import * as direct from './core.mjs';
observe(live);
observe(plain);
observe(baseline);
observe(outer['x-y']);
observe(direct['foo\u002dbar']);
observe(outer['data-view'] === direct);
