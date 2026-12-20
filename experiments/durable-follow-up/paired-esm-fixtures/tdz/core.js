import { pair } from './peer.js'; export let count = 1; observe(count); await pause(1); count = 8; observe(count);
