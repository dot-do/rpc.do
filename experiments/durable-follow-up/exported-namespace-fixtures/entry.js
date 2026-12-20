import * as direct from './core.js';
import * as outer from './barrel.js';
import forwarded, { alias, local } from './forward.js';
observe(outer.ns.value);
observe(outer.ns.default);
observe(outer.ns === direct);
observe(outer.default === forwarded);
observe(alias === local);
observe(forwarded.value);
