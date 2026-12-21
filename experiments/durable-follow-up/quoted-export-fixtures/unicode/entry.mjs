import { '\u00e9' as first, 'e\u0301' as second, '\u{1F30D}' as world } from './core.mjs';
import * as ns from './core.mjs';
observe(first);
observe(second);
observe(world);
observe(ns['\u00e9']);
observe(ns['é']);
observe(Object.keys(ns).join(','));
