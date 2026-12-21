declare function observe(x: number): void;
class Base {
  #slot: number;
  constructor(n: number) { this.#slot = n; }
  baseRead(a: number): number { return this.#slot + a; }
}
class Derived extends Base {
  #slot: number;
  constructor(n: number) { super(n + 2); this.#slot = n + 10; }
  ownRead(a: number): number { return this.#slot + a; }
  combined(a: number): number { return super.baseRead(a) + this.#slot; }
}
const left = new Derived(7);
const right = new Derived(11);
observe(left.baseRead(1));
observe(right.ownRead(1));
export const total = right.combined(2);
