import { Shelf } from "./state.mjs";
declare function observe(x: number): void;
observe(Shelf.Inner.left);
observe(Shelf.Inner.right);
export const latest = Shelf.Inner.left;
