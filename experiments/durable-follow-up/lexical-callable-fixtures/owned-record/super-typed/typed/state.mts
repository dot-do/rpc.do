declare function observe(x: number): void;
class Base {
  declare raw: number;
  constructor(initial: number) { this.raw = initial; }
  value(a: number): number { return this.raw + a; }
}
class Derived extends Base {
  declare extra: number;
  constructor(initial: number) { super(initial + 2); this.extra = initial; }
  override value(a: number): number { return super.value(a + 1) + this.extra; }
}
const left = new Derived(7);
const right = new Derived(11);
observe(left.value(1));
observe(right.value(1));
export const total = right.value(2);
