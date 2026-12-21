class Point {
  constructor(initial) { this.raw = initial; return 99; }
  add(a,b) { return this.raw + a + b; }
  getValue(a) { return this.raw + a; }
}
const left = new Point(7);
const right = new Point(11);
observe(left.add(1,2));
observe(right.add(1,2));
left.raw = 19;
observe(left.getValue(0));
observe(right.raw);
export const latest = right.add(2,3);
