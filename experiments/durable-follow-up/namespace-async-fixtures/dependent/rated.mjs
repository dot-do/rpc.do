import { price as base } from './left.mjs';
let rating = base;
export { rating as 'é', rating as '\uE000' };
observe(rating);
await pause(1);
rating = 6;
observe(rating);
