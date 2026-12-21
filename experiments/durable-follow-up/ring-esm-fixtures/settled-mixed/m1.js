import { val as hub } from './m0.js'; export let val = 1; observe(val); await Promise.allSettled([Promise.reject(42), Promise.resolve(7)]); val = 8; observe(val);
