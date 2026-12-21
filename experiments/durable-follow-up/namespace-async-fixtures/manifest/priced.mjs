import cfg from './settings.json' with { type: 'json' };
let price = cfg.count;
export { price as 'é', price as '🌍' };
observe(price);
await pause(1);
price = 8;
observe(price);
