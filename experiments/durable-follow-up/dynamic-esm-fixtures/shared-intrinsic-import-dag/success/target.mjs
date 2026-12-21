import { value as relay } from './relay.mjs';
observe(8);
export const value = relay;
observe(value);
