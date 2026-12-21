class Base {
  constructor(initial) { this.raw = initial; throw 42; }
  getValue(a) { return this.raw + a; }
}
class Derived extends Base {
  constructor(initial) { super(initial + 2); this.extra = initial; }
  combined(a) { return this.raw + this.extra + a; }
}
observe(7);
const child = new Derived(9);
export const latest = child.combined(0);
