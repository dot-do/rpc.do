import { val as hub } from './m0.js'; export let val = (await Promise.all([Promise.resolve(42), Promise.resolve(7)]))[0]; observe(val);
