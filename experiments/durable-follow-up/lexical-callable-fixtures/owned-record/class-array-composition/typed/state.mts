declare function observe(x: number): void;
class Point {
  declare raw: number;
  constructor(initial: number) { this.raw = initial; }
  add(a: number, b: number): number { return this.raw + a + b; }
}
const left = new Point(7);
const right = new Point(11);
observe(left.add(1, 2));
observe(right.add(1, 2));
export const total = right.add(2, 3);
