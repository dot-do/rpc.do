import { val as hub } from './m0.js'; export let val = 1; observe(val); val = (await Promise.all([Promise.resolve(42), Promise.resolve(7)]))[1]; observe(val);
