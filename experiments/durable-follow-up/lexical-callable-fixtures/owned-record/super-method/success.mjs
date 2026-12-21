class Base {
  constructor(initial) { this.raw = initial; }
  value(a) { return this.raw + a; }
  peek(a) { return a; }
}
class Derived extends Base {
  constructor(initial) { super(initial + 2); this.extra = initial; }
  value(a) { return super.value(a + 1) + this.extra; }
  peek(a) { return super.peek(a + 1); }
}
const left = new Derived(7);
const right = new Derived(11);
const base = new Base(3);
observe(left.value(1));
observe(right.value(1));
observe(base.value(1));
const detached = left.peek;
observe(detached(4));
export const latest = right.value(2);
