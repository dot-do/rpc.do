observe(2);
export const outcome = await import('./other.mjs').catch(error => error);
observe(5);
