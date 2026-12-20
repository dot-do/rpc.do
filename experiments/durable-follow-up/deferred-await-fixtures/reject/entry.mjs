observe(3);
const first = await import('./target.mjs');
observe(first.value);
const again = await import('./target.mjs');
observe(first === again);
