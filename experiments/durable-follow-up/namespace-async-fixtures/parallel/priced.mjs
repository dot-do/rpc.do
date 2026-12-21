let price = 1;
export { price as 'é', price as '🌍' };
observe(price);
await pause(1);
price = 8;
observe(price);
