import { val as hub } from './m0.js'; export let val = 1; observe(val); await Promise.race([Promise.resolve(42), Promise.reject(7)]); val = 8; observe(val);
