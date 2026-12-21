import { ready } from './state.mjs';
declare function observe(x: number): void;
observe(ready);

class Point {
  declare raw: number;
  constructor(initial: number) { this.raw = initial; }
  add(a: number, b: number): number { return this.raw + a + b; }
}
function pair(a: number = 4, b: number = a + 3): number {
  return a + a + b + arguments.length;
}
const point = new Point(7);
const empty: [] = [];
const one: [number?] = [,];

const sparse: [number?, number?] = [, 8];
const copy: [number?, number?] = [...sparse];
const total = point.add(1, 2);
observe(total);
export const copied = pair(...copy);
export const latest = pair(point.raw, ...empty);
export const withHole = pair(point.raw, ...one);

observe(latest);
