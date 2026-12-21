observe(3);
const same = await import('./target.mjs').catch(e => e);
observe(same === same);
export const val = 4;
