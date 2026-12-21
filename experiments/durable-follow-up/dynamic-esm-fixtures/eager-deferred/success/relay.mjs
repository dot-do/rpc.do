import { value as leaf } from './leaf.mjs';
observe(6);
await Promise.resolve(10).then(n => n + 1);
export const value = leaf;
observe(7);
