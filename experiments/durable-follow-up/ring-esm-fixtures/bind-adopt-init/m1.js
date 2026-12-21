import { val as hub } from './m0.js'; export let val = await Promise.resolve(42).then(x => Promise.resolve(x + 7)); observe(val);
