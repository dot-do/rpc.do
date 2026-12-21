import { result } from './owner.mjs';
import './sibling.mjs';
observe(result);
export const latest = result;
