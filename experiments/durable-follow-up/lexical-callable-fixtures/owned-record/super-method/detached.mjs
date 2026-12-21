class Base {
  constructor(initial) { this.raw = initial; }
  value(a) { return this.raw + a; }
}
class Derived extends Base {
  constructor(initial) { super(initial + 2); this.extra = initial; }
  value(a) { return super.value(a) + this.extra; }
}
const instance = new Derived(7);
observe(instance.value(1));
const detached = instance.value;
observe(detached(2));
export const latest = instance.raw;
