import { total } from "./state.mjs";
declare function observe(x: number): void;
observe(total);
function pair(a: number = 4, b: number = a + 3): number {
  return a + a + b + arguments.length
}
const explicit: [undefined, number] = [undefined, 8]
const sparse: [number?, number?] = [,8]
const missing: [] = []
const zero: [number, number] = [0,0]
export const explicitResult = pair(...explicit)
export const sparseResult = pair(...sparse)
export const missingResult = pair(...missing)
export const latest = pair(...zero)
