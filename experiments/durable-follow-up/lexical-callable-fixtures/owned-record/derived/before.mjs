class Base {
  constructor(initial) { this.raw = initial; }
  getValue(a) { return this.raw + a; }
}
class Derived extends Base {
  constructor(initial) { this.extra = initial; super(initial + 2); }
  combined(a) { return this.raw + this.extra + a; }
}
observe(7);
const child = new Derived(9);
export const latest = child.combined(0);
