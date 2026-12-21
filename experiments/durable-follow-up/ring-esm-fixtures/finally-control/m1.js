import { val as hub } from './m0.js'; export let val = 1; observe(val); await Promise.resolve(42).then(x => x + 0); val = 8; observe(val);
