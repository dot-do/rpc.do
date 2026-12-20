import { val as hub } from './m0.js'; export let val = 1; observe(val); await pause(1); val = 8; observe(val); await pause(0); val = 10; observe(val);
