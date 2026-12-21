import { val as hub } from './m0.js'; export let val = 1; observe(val); await Promise.allSettled([pending(0), pending(1)]); val = 8; observe(val);
