import { val as unused } from './m1.js'; export let val = 0; observe(val);
await pause(1); val = 7; observe(val);
