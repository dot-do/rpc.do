import { outcome } from './requester.mjs';
import { visible } from './eager.mjs';
observe(visible);
const cached = await import('./target.mjs').catch(error => error);
observe(cached === outcome);
export const latest = 50;
