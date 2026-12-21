import { val as hub } from './m0.js'; export let val = 1; observe(val); await Promise.resolve(7).then(x => Promise.reject(x + 5)).then(x => { throw 999; }, e => e + 30); val = 8; observe(val);
