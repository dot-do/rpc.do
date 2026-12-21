declare function observe(x: number): void;
class Point {
  declare raw: number;
  constructor(x: number) { this.raw = x; }
  size(x: number, y: number) { return this.raw + x + y; }
}
function pair(a: number = 4, b = a + 3) {
  return a + a + b + arguments.length;
}
const point = new Point(7);
const hole: [number?] = [,];
observe(point.size(2, 1));
await Promise.resolve(11);
point.raw = 2;
observe(pair(point.raw, ...hole));
await Promise.resolve(12);
point.raw = 0;
export const latest = pair(point.raw, ...hole);
observe(point.size(3, 1));
observe(latest);
