import { val as hub } from './m0.js'; export let val = 1; observe(val); val = await Promise.resolve(42).then(x => { throw 44; }).then(undefined, e => e + 3); observe(val);
