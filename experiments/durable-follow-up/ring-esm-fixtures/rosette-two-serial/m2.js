import { val as left } from './m1.js'; import { val as hub } from './m0.js'; export let val = 2; observe(left); observe(val); await pause(1); val = 7; observe(val);
