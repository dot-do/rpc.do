import {outcome as left} from './left.mjs';
import {outcome as right} from './right.mjs';
observe(left === right);
observe(7);
const late = await import('./target.mjs').catch(error => error);
observe(left === late);
observe(right === late);
export const latest = 9;
