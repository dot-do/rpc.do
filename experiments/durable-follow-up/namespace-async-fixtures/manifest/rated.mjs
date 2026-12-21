import cfg from './settings.json' with { type: 'json' };
let rating = cfg.count;
export { rating as 'é', rating as '\uE000' };
observe(rating);
await pause(1); rating = 6;
observe(rating);
