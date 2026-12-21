import { outcome as one } from './importleft.mjs';
import { outcome as two } from './importright.mjs';
observe(one === two);
const cached = await import('./entry.mjs').catch(error => error);
observe(cached === one);
export const latest = 300;
