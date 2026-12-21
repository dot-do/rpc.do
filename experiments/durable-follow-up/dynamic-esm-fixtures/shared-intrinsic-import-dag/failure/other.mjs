import { value as relay } from './relay.mjs';
observe(12);
export const value = relay;
observe(value);
