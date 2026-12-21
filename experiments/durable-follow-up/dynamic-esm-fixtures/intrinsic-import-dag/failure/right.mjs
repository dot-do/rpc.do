observe(2);
export const outcome = await import('./target.mjs').catch(error => error);
observe(5);
