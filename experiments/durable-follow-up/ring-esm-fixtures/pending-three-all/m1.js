import { val as hub } from './m0.js'; export let val = 1; observe(val); await Promise.all([pending(0), pending(1), pending(2)]); val = 8; observe(val);
