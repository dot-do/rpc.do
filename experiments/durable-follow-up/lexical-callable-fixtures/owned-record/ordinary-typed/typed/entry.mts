import { total } from "./state.mjs";
declare function observe(x: number): void;
observe(total(3, 1));
observe(total(1, 3));
export const latest = total(2, 3);
