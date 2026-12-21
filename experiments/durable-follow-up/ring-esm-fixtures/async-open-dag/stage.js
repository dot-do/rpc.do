import { boot } from './boot.js'; export let stage = boot; observe(stage); await pause(1); stage = 9; observe(stage);
