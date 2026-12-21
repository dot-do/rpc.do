declare function observe(x: number): void;
class Base {
  declare raw: number;
  constructor(initial: number) { this.raw = initial; }
  getValue(a: number): number { return this.raw + a; }
}
class Derived extends Base {
  declare extra: number;
  constructor(initial: number) { super(initial + 2); this.extra = initial; }
  combined(a: number): number { return this.raw + this.extra + a; }
}
const left = new Derived(7);
const right = new Derived(11);
observe(left.getValue(0));
observe(right.getValue(0));
export const total = right.combined(2);
