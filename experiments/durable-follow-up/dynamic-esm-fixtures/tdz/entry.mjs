import { ready } from './setup.js';
observe(ready);
const first = await import('./data.mjs');
observe(first.value);
const second = await import('./data.mjs');
observe(first === second);
observe(second.value);
