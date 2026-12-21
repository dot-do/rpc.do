observe(20);
export const outcome = await import('./target.mjs').catch(error => error);
observe(21);
