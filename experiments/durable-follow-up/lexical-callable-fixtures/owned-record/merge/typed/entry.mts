import { Shelf } from "./state.mjs";
declare function observe(x: number): void;
observe(Shelf.left);
observe(Shelf.right);
export const latest = Shelf.left;
