import { val as hub } from './m0.js'; export let val = 1; observe(val); await Promise.resolve(42).then(x => x + 1, e => { throw 777; }); val = 8; observe(val);
