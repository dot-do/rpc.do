import { val as other } from './tail.js'; export let val = other; observe(val); await pause(1); val = 9; observe(val);
