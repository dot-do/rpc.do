class Base {
  constructor(initial) { this.raw = initial; return 99; }
  getValue(a) { return this.raw + a; }
}
class Derived extends Base {
  constructor(initial) { super(initial + 2); this.extra = initial; }
  combined(a) { return this.raw + this.extra + a; }
}
const left = new Derived(7);
const right = new Derived(11);
const plain = new Base(3);
observe(left.getValue(0));
observe(right.getValue(0));
observe(plain.getValue(0));
observe(left.combined(1));
left.raw = 19;
observe(right.raw);
export const latest = right.combined(2);
