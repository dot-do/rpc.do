import { val as hub } from './m0.js'; export let val = await Promise.resolve(42).then(x => x + 2).then(x => x + 5); observe(val);
