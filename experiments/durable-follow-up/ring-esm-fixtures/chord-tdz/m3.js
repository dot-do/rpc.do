import { val as root } from './m0.js'; observe(root); export let val = 3; observe(val);
await pause(1); val = 8; observe(val);
