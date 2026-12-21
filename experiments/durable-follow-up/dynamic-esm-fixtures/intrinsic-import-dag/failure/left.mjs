observe(1);
export const outcome = await import('./target.mjs').catch(error => error);
observe(4);
