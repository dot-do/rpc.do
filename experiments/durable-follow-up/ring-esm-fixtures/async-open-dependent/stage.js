import { side as boot } from './sibling.js'; export let stage = boot; observe(stage); await pause(1); stage = 9; observe(stage);
