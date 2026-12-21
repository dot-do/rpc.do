import { val as other } from './tail.js'; export let val = other; observe(val); await pause(0); val = 9; observe(val);
