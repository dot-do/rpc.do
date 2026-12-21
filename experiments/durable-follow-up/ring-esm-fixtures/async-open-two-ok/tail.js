import { val as root } from './root.js'; import { val as source } from './leaf.js'; export let val = source; observe(val); await pause(1); val = 8; observe(val);
