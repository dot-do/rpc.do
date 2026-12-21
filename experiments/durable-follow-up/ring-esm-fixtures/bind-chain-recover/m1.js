import { val as hub } from './m0.js'; export let val = 1; observe(val); val = await Promise.reject(42).then(undefined, e => e + 5); observe(val);
