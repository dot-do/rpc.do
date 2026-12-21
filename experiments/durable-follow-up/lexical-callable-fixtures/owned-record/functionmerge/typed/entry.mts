import { total } from "./state.mjs";
declare function observe(x: number): void;
observe(total(4));
observe(total.base);
export const latest = total(9);
