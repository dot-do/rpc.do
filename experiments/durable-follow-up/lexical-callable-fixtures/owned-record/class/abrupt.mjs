class Boom {
  constructor(initial) { this.raw = initial; throw 42; }
  getValue(a) { return this.raw + a; }
}
observe(7);
const child = new Boom(9);
observe(child.getValue(0));
export const latest = child.raw;
