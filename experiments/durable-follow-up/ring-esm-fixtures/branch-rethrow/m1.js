import { val as hub } from './m0.js'; export let val = 1; observe(val); await Promise.reject(42).then(undefined, e => { throw e; }); val = 8; observe(val);
