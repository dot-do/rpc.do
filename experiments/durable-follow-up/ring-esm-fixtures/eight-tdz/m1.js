import { val as hub } from './m0.js'; export let val = 1; observe(val); observe(hub); await pause(1); val = 8; observe(val);
