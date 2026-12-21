observe(1);
const target = await import('./target.mjs');
observe(target.value);
