import { ready } from './setup.js';
observe(ready);
const absent = await import('./missing.mjs');
observe(absent.value);
const later = await import('./data.mjs');
observe(later.value);
