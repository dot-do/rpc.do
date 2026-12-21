import { value as shared } from './relay.mjs';
observe(30);
export const visible = shared;
observe(visible);
